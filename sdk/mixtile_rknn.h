#ifndef MIXTILE_RKNN_H
#define MIXTILE_RKNN_H

#include <rknn_api.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct mixtile_rknn mixtile_rknn;

typedef struct {
    const void *data;
    size_t size;
    rknn_tensor_type type;
    rknn_tensor_format layout;
} mixtile_input;

enum { MIXTILE_INVALID_ARGUMENT = -1001, MIXTILE_OUT_OF_MEMORY = -1002, MIXTILE_OUTPUTS_HELD = -1003 };

/* Use one context per thread or serialize calls on a context. Errors are negative. */
int mixtile_open(const char *model_path, mixtile_rknn **context);
void mixtile_close(mixtile_rknn *context);
int mixtile_version(const mixtile_rknn *context, rknn_sdk_version *version);
int mixtile_counts(const mixtile_rknn *context, rknn_input_output_num *counts);
int mixtile_tensor(const mixtile_rknn *context, int input, uint32_t index, rknn_tensor_attr *attributes);
/* Inputs are packed, with batch/layout from the model and type from the caller. */
int mixtile_infer(mixtile_rknn *context, const mixtile_input *inputs, uint32_t count);
/* Float32 output pointers stay valid until release or close. */
int mixtile_output(const mixtile_rknn *context, uint32_t index, const float **data, size_t *count);
int mixtile_release(mixtile_rknn *context);

#ifdef __cplusplus
}
#endif
#endif
