#include "mixtile_rknn.h"
#include <algorithm>
#include <chrono>
#include <fstream>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

static void check(int rc, const char *operation) {
    if (rc != 0) throw std::runtime_error(std::string(operation) + " failed (" + std::to_string(rc) + ")");
}

static void classify(mixtile_rknn *handle, const mixtile_input &input,
                     const std::vector<std::string> &labels, size_t frame) {
    auto start = std::chrono::steady_clock::now();
    check(mixtile_infer(handle, &input, 1), "mixtile_infer");
    auto elapsed = std::chrono::steady_clock::now() - start;
    const float *scores = nullptr;
    size_t count = 0;
    check(mixtile_output(handle, 0, &scores, &count), "mixtile_output");
    if (count != labels.size()) throw std::runtime_error("Expected 1000 ImageNet classes.");
    auto index = std::max_element(scores, scores + count) - scores;
    check(mixtile_release(handle), "mixtile_release");

    if (frame) std::cout << "Frame " << frame << "  ";
    std::cout << "Top 1 [" << index << "] " << labels[index] << (frame ? "  " : "\n")
              << "Inference " << std::chrono::duration<double, std::milli>(elapsed).count()
              << " ms" << std::endl;
}

int main(int argc, char **argv) try {
    if (argc != 4) {
        std::cerr << "Usage: classify model.rknn <crop.rgb|-> synset.txt\n"
                  << "Use - for a stream of 224x224 RGB24 frames on stdin.\n";
        return 2;
    }
    std::ifstream names(argv[3]);
    std::vector<std::string> labels(1000);
    for (auto &label : labels)
        if (!std::getline(names, label)) throw std::runtime_error("Expected 1000 ImageNet labels.");

    const bool stream = std::string(argv[2]) == "-";
    std::ifstream file;
    if (!stream) file.open(argv[2], std::ios::binary);
    std::istream &pixels = stream ? std::cin : file;
    if (!pixels) throw std::runtime_error("Cannot open RGB input.");

    mixtile_rknn *handle = nullptr;
    check(mixtile_open(argv[1], &handle), "mixtile_open");
    std::unique_ptr<mixtile_rknn, decltype(&mixtile_close)> model(handle, mixtile_close);
    rknn_input_output_num io{};
    check(mixtile_counts(handle, &io), "mixtile_counts");
    if (io.n_input != 1 || io.n_output != 1) throw std::runtime_error("Expected one input and one output.");

    std::vector<unsigned char> rgb(224 * 224 * 3);
    mixtile_input input{rgb.data(), rgb.size(), RKNN_TENSOR_UINT8, RKNN_TENSOR_NHWC};
    size_t frames = 0;
    while (pixels.read(reinterpret_cast<char *>(rgb.data()), rgb.size())) {
        if (!stream && pixels.peek() != EOF) throw std::runtime_error("Expected a single RGB frame.");
        ++frames;
        classify(handle, input, labels, stream ? frames : 0);
        if (!stream) return 0;
    }
    if (!frames || pixels.gcount() || !pixels.eof())
        throw std::runtime_error("Expected complete 224x224 RGB24 frames (150528 bytes each).");
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
