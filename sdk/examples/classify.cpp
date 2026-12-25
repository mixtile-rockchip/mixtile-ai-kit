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

int main(int argc, char **argv) try {
    if (argc != 4) {
        std::cerr << "Usage: classify model.rknn crop.rgb synset.txt\n";
        return 2;
    }
    std::vector<unsigned char> rgb(224 * 224 * 3);
    std::ifstream pixels(argv[2], std::ios::binary);
    if (!pixels.read(reinterpret_cast<char *>(rgb.data()), rgb.size()) || pixels.peek() != EOF)
        throw std::runtime_error("Expected exactly 224 x 224 RGB pixels.");

    mixtile_rknn *handle = nullptr;
    check(mixtile_open(argv[1], &handle), "mixtile_open");
    std::unique_ptr<mixtile_rknn, decltype(&mixtile_close)> model(handle, mixtile_close);
    rknn_input_output_num io{};
    check(mixtile_counts(handle, &io), "mixtile_counts");
    if (io.n_input != 1 || io.n_output != 1) throw std::runtime_error("Expected one input and one output.");

    // Open once. Repeat the infer, output and release calls for subsequent frames.
    mixtile_input input{rgb.data(), rgb.size(), RKNN_TENSOR_UINT8, RKNN_TENSOR_NHWC};
    auto start = std::chrono::steady_clock::now();
    check(mixtile_infer(handle, &input, 1), "mixtile_infer");
    auto elapsed = std::chrono::steady_clock::now() - start;
    const float *scores = nullptr;
    size_t count = 0;
    check(mixtile_output(handle, 0, &scores, &count), "mixtile_output");
    if (count != 1000) throw std::runtime_error("Expected 1000 ImageNet classes.");
    auto index = std::max_element(scores, scores + count) - scores;
    check(mixtile_release(handle), "mixtile_release");

    std::ifstream labels(argv[3]);
    std::string label;
    for (decltype(index) i = 0; i <= index; ++i)
        if (!std::getline(labels, label)) throw std::runtime_error("Missing class label.");
    std::cout << "Top 1 [" << index << "] " << label << "\nInference "
              << std::chrono::duration<double, std::milli>(elapsed).count() << " ms\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
