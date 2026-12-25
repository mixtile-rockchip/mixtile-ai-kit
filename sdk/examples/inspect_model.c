#include "mixtile_rknn.h"
#include <stdio.h>

int main(int argc, char **argv) {
    if (argc != 2) {
        fprintf(stderr, "Usage: %s model.rknn\n", argv[0]);
        return 2;
    }
    mixtile_rknn *model = NULL;
    rknn_sdk_version version;
    rknn_input_output_num counts;
    int status = mixtile_open(argv[1], &model);
    if (status == 0) status = mixtile_version(model, &version);
    if (status == 0) status = mixtile_counts(model, &counts);
    if (status == 0) {
        printf("Runtime %s\nDriver %s\nInputs %u\nOutputs %u\n", version.api_version, version.drv_version,
               counts.n_input, counts.n_output);
    } else {
        fprintf(stderr, "RKNN error %d\n", status);
    }
    mixtile_close(model);
    return status != 0;
}
