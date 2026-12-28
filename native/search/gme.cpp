// RK1820 GME-Qwen2-VL and Qwen3 batch encoder. Each job uses one reserved PCIe device.
// Inputs are numbered 448x448 RGB24 files followed by UTF-8 text files.
#include <algorithm>
#include <chrono>
#include <cstring>
#include <fstream>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#include "rknn3_api.h"
#include "Tokenizer.h"

using namespace std;
using Clock = chrono::steady_clock;
constexpr int side = 448;

void check(int ret, const char *what) {
    if (ret < 0) throw runtime_error(string(what) + ": " + to_string(ret));
}

struct Model {
    rknn3_context ctx = 0;
    void open(const string &prefix) {
        rknn3_init_extend ext{};
        ext.device_id = getenv("RKNN3_DEVICE_ID");
        if (!ext.device_id || !*ext.device_id) throw runtime_error("Missing RK1820 device");
        check(rknn3_init(&ctx, &ext), "device");
        check(rknn3_load_model_from_path(ctx, (prefix+".rknn").c_str(), (prefix+".weight").c_str()), "load");
        rknn3_config cfg{};
        cfg.run_core_mask = 0xff;
        check(rknn3_model_init(ctx, &cfg), "init");
    }
    ~Model() { if (ctx) rknn3_destroy(ctx); }
};

struct Tensor {
    rknn3_context ctx;
    rknn3_tensor_attr attr{};
    rknn3_tensor tensor{};
    Tensor(Model &model, rknn3_query_cmd cmd) : ctx(model.ctx) {
        check(rknn3_query(ctx, cmd, &attr, sizeof(attr)), "tensor");
        tensor.attr = &attr;
        tensor.mem = rknn3_create_mem(ctx, attr.aligned_size, attr.core_id, RKNN3_FLAG_MEMORY_CACHEABLE);
        if (!tensor.mem || !tensor.mem->virt_addr) throw runtime_error("Tensor allocation failed");
    }
    ~Tensor() { rknn3_destroy_mem(ctx, tensor.mem); }
};

struct Embeddings {
    const float16 *data;
    size_t bytes, width;
    Embeddings(const string &prefix, int vocab) {
        int fd = open((prefix + ".embed.bin").c_str(), O_RDONLY);
        if (fd < 0) throw runtime_error("Missing embeddings");
        struct stat st{};
        if (fstat(fd, &st) || vocab <= 0 || !st.st_size || st.st_size % (sizeof(float16)*vocab)) {
            close(fd);
            throw runtime_error("Invalid vocabulary");
        }
        bytes = st.st_size;
        width = bytes / vocab;
        data = static_cast<float16 *>(mmap(nullptr, bytes, PROT_READ, MAP_PRIVATE, fd, 0));
        close(fd);
        if (data == MAP_FAILED) throw runtime_error("Cannot map embeddings");
    }
    ~Embeddings() { munmap(const_cast<float16 *>(data), bytes); }
};

int lookup(void *context, int32_t *tokens, uint64_t count, void *out, uint64_t size) {
    auto &table = *static_cast<Embeddings *>(context);
    if (size != count * table.width) return -1;
    for (size_t i = 0; i < count; ++i) {
        if (tokens[i] < 0 || size_t(tokens[i]) >= table.bytes / table.width) return -1;
        memcpy(static_cast<char *>(out) + i * table.width,
               reinterpret_cast<const char *>(table.data) + tokens[i] * table.width, table.width);
    }
    return 0;
}

int capture(void *context, rknn3_tensor *outputs, uint32_t count, LLMOutputCallbackState state) {
    if (state != RKLLM_OUTPUT_CALLBACK_PREFILL_FINISHED) return 0;
    if (count != 1 || outputs[0].attr->dtype != RKNN3_TENSOR_FLOAT16) return -1;
    auto &result = *static_cast<vector<float> *>(context);
    auto *values = static_cast<float16 *>(outputs[0].mem->virt_addr);
    result.resize(outputs[0].attr->n_elems);
    transform(values, values + result.size(), result.begin(), fp16_to_fp32);
    return 0;
}

void prepareImages(const string &prefix, vector<vector<float16>> &features, Clock::duration &elapsed) {

    Model visual;
    visual.open(prefix+"-vision");
    Tensor input(visual, RKNN3_QUERY_INPUT_ATTR), output(visual, RKNN3_QUERY_OUTPUT_ATTR);
    if (input.attr.n_elems != side*side*3 || input.attr.dtype != RKNN3_TENSOR_UINT8 ||
        output.attr.dtype != RKNN3_TENSOR_FLOAT16) throw runtime_error("Unsupported vision graph");
    for (size_t i = 0; i < features.size(); ++i) {
        ifstream file(to_string(i)+".rgb", ios::binary);
        if (!file.read(static_cast<char *>(input.tensor.mem->virt_addr), input.attr.n_elems))
            throw runtime_error("Incomplete image");
        auto start = Clock::now();
        check(rknn3_mem_sync(visual.ctx, input.tensor.mem, RKNN3_MEMORY_SYNC_TO_DEVICE), "sync");
        check(rknn3_run(visual.ctx, &input.tensor, 1, &output.tensor, 1), "vision");
        check(rknn3_mem_sync(visual.ctx, output.tensor.mem, RKNN3_MEMORY_SYNC_FROM_DEVICE), "read");
        elapsed += Clock::now() - start;
        auto *f = static_cast<float16 *>(output.tensor.mem->virt_addr);
        features[i].assign(f, f + output.attr.n_elems);
    }
}

void serve(const string &prefix, bool gme) {
    const string llm = gme ? prefix+"-llm" : prefix;
    Tokenizer tokenizer(TOKENIZER_BACKEND_LLAMA, (llm+".tokenizer.gguf").c_str());
    VocabInfo vocab{};
    tokenizer.GetVocabInfo(&vocab);
    Embeddings table(llm, vocab.vocab_size);
    Model model;
    model.open(llm);
    Tensor output(model, RKNN3_QUERY_OUTPUT_ATTR);
    rknn3_llm_config config{};
    check(rknn3_query(model.ctx, RKNN3_QUERY_LLM_CONFIG, &config, sizeof(config)), "config");
    rknn3_llm_param settings{};
    char logits[] = "output";
    settings.logits_name = logits;
    settings.max_context_len = config.max_ctx_len;
    settings.sampling_param.top_k = 1;
    settings.sampling_param.top_p = 0.001f;
    settings.sampling_param.temperature = 0.1f;
    settings.sampling_param.repeat_penalty = 1.0f;
    auto &v = settings.vocab_info;
    v.vocab_size = vocab.vocab_size;
    v.n_special_eos_id = vocab.n_special_eos_id;
    v.n_special_bos_id = vocab.n_special_bos_id;
    memcpy(v.special_eos_id, vocab.special_eos_id, sizeof(v.special_eos_id));
    memcpy(v.special_bos_id, vocab.special_bos_id, sizeof(v.special_bos_id));
    vector<float> result;
    RKLLMCallback cb{};
    cb.tokenizer_callback = [](void *t, const char *s, int32_t n, int32_t *out, int32_t max) {
        return static_cast<Tokenizer *>(t)->Tokenize(s, n, out, max);
    };
    cb.tokenizer_userdata = &tokenizer;
    cb.embed_callback = lookup;
    cb.embed_userdata = &table;
    cb.output_callback = capture;
    cb.output_userdata = &result;
    cb.output_tensors = &output.tensor;
    cb.n_output_tensors = 1;
    cb.result_callback = [](void *, RKLLMResult *, LLMCallState state) {return state == RKLLM_RUN_ERROR ? -1 : 0;};
    unique_ptr<rknn3_session, decltype(&rknn3_session_destroy)> session(
        rknn3_session_init(model.ctx, &settings, 1), rknn3_session_destroy);
    if (!session) throw runtime_error("Session init failed");
    check(rknn3_session_set_callback(session.get(), &cb), "callbacks");
    int images, total;
    cout << "\x1eREADY" << endl;
    while (cin >> images >> total) {
        if (images < 0 || (!gme && images) || total < 1 || images > total || total > 32)
            throw runtime_error("Invalid batch");
        vector<vector<float16>> features(images);
        Clock::duration elapsed{};
        if (images) prepareImages(prefix, features, elapsed);
        for (int i = 0; i < total; ++i) {
            rknn3_llm_input input{};
            string text;
            if (i < images) text = "<image>";
            else {
                ifstream file(to_string(i)+".txt");
                if (!getline(file,text) || text.empty() || text.size()>1024) throw runtime_error("Bad text");
            }
            string prompt = !gme ? text : "<|im_start|>system\nYou are a helpful assistant.<|im_end|>\n<|im_start|>user\n" +
                            text + "<|im_end|>\n<|im_start|>assistant\n<|endoftext|>";
            if (i < images) {
                input.input_type = RKNN3_LLM_INPUT_MULTIMODAL;
                auto &mm = input.multimodal_input;
                mm.name = "input_embeds";
                mm.prompt = prompt.c_str();
                auto &image = mm.image;
                image.n_image = 1;
                image.n_image_tokens = features[i].size()*sizeof(float16)/table.width;
                if (image.n_image_tokens != 256) throw runtime_error("Unexpected image token count");
                image.image_embed = features[i].data();
                image.image_start = "<|vision_start|>";
                image.image_end = "<|vision_end|>";
                image.image_content = "<|image_pad|>";
                image.image_height = image.image_width = side;
            } else {
                input.input_type = RKNN3_LLM_INPUT_PROMPT;
                input.llm_input.name = "input_embeds";
                input.llm_input.prompt = prompt.c_str();
            }
            result.clear();
            rknn3_llm_infer_param infer{};
            infer.max_new_tokens = 1;
            auto start = Clock::now();
            check(rknn3_session_run(session.get(), &input, 1, &infer), "encode");
            elapsed += Clock::now() - start;
            if (result.empty() || result.size()*sizeof(float16) != table.width)
                throw runtime_error("Invalid embedding dimension");
            ofstream file(to_string(i)+".f32", ios::binary);
            if (!file.write(reinterpret_cast<char *>(result.data()), result.size()*sizeof(float)))
                throw runtime_error("Cannot save vector");
        }
        cout << "search_ms " << chrono::duration<double, milli>(elapsed).count() << "\n\x1eREADY" << endl;
    }
}

int main(int argc, char **argv) {
    if (argc != 3) return 2;
    try {
        serve(argv[1], string(argv[2]) == "gme");
    } catch (const exception &e) {
        cerr << e.what() << endl;
        return 1;
    }
    return 0;
}
