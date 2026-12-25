#include "mixtile_rknn.h"

#include <stdlib.h>
#include <string.h>

struct mixtile_rknn {
    rknn_context handle;
    rknn_input_output_num counts;
    rknn_input *inputs;
    rknn_output *outputs;
    int outputs_held;
};

int mixtile_open(const char *model_path, mixtile_rknn **result) {
    if (model_path == NULL || result == NULL) return MIXTILE_INVALID_ARGUMENT;
    *result = NULL;
    mixtile_rknn *context = calloc(1, sizeof(*context));
    if (context == NULL) return MIXTILE_OUT_OF_MEMORY;
    int status = rknn_init(&context->handle, (void *)model_path, 0, 0, NULL);
    if (status != RKNN_SUCC) goto failed;
    status = rknn_query(context->handle, RKNN_QUERY_IN_OUT_NUM, &context->counts, sizeof(context->counts));
    if (status != RKNN_SUCC) goto failed;
    context->inputs = calloc(context->counts.n_input, sizeof(*context->inputs));
    context->outputs = calloc(context->counts.n_output, sizeof(*context->outputs));
    if (context->inputs == NULL || context->outputs == NULL) {
        status = MIXTILE_OUT_OF_MEMORY;
        goto failed;
    }
    *result = context;
    return RKNN_SUCC;
failed:
    mixtile_close(context);
    return status;
}

int mixtile_release(mixtile_rknn *context) {
    if (context == NULL) return MIXTILE_INVALID_ARGUMENT;
    if (!context->outputs_held) return RKNN_SUCC;
    int status = rknn_outputs_release(context->handle, context->counts.n_output, context->outputs);
    if (status == RKNN_SUCC) context->outputs_held = 0;
    return status;
}

void mixtile_close(mixtile_rknn *context) {
    if (context == NULL) return;
    mixtile_release(context);
    if (context->handle) rknn_destroy(context->handle);
    free(context->inputs);
    free(context->outputs);
    free(context);
}

int mixtile_version(const mixtile_rknn *context, rknn_sdk_version *version) {
    if (context == NULL || version == NULL) return MIXTILE_INVALID_ARGUMENT;
    return rknn_query(context->handle, RKNN_QUERY_SDK_VERSION, version, sizeof(*version));
}

int mixtile_counts(const mixtile_rknn *context, rknn_input_output_num *counts) {
    if (context == NULL || counts == NULL) return MIXTILE_INVALID_ARGUMENT;
    *counts = context->counts;
    return RKNN_SUCC;
}

int mixtile_tensor(const mixtile_rknn *context, int input, uint32_t index, rknn_tensor_attr *attributes) {
    if (context == NULL || attributes == NULL || index >= (input ? context->counts.n_input : context->counts.n_output)) {
        return MIXTILE_INVALID_ARGUMENT;
    }
    memset(attributes, 0, sizeof(*attributes));
    attributes->index = index;
    return rknn_query(context->handle, input ? RKNN_QUERY_INPUT_ATTR : RKNN_QUERY_OUTPUT_ATTR, attributes, sizeof(*attributes));
}

static size_t element_size(rknn_tensor_type type) {
    switch (type) {
        case RKNN_TENSOR_FLOAT32: case RKNN_TENSOR_UINT32: case RKNN_TENSOR_INT32: return 4;
        case RKNN_TENSOR_FLOAT16: case RKNN_TENSOR_UINT16: case RKNN_TENSOR_INT16: return 2;
        case RKNN_TENSOR_UINT8: case RKNN_TENSOR_INT8: case RKNN_TENSOR_BOOL: return 1;
        case RKNN_TENSOR_INT64: return 8;
        default: return 0;
    }
}

int mixtile_infer(mixtile_rknn *context, const mixtile_input *inputs, uint32_t count) {
    if (context == NULL || inputs == NULL || count != context->counts.n_input) return MIXTILE_INVALID_ARGUMENT;
    if (context->outputs_held) return MIXTILE_OUTPUTS_HELD;
    for (uint32_t index = 0; index < count; ++index) {
        rknn_tensor_attr attributes;
        int status = mixtile_tensor(context, 1, index, &attributes);
        if (status != RKNN_SUCC) return status;
        const mixtile_input *input = &inputs[index];
        const size_t element = element_size(input->type);
        if (input->data == NULL || !element || input->size > UINT32_MAX || input->size / element != attributes.n_elems ||
            input->size % element || (input->layout != RKNN_TENSOR_NHWC && input->layout != RKNN_TENSOR_NCHW &&
                                       input->layout != RKNN_TENSOR_UNDEFINED)) return MIXTILE_INVALID_ARGUMENT;
        context->inputs[index] = (rknn_input){.index = index, .buf = (void *)input->data, .size = (uint32_t)input->size,
                                              .type = input->type, .fmt = input->layout == RKNN_TENSOR_UNDEFINED ?
                                               attributes.fmt : input->layout};
    }
    int status = rknn_inputs_set(context->handle, count, context->inputs);
    if (status != RKNN_SUCC) return status;
    status = rknn_run(context->handle, NULL);
    if (status != RKNN_SUCC) return status;
    for (uint32_t index = 0; index < context->counts.n_output; ++index) {
        context->outputs[index] = (rknn_output){.index = index, .want_float = 1};
    }
    status = rknn_outputs_get(context->handle, context->counts.n_output, context->outputs, NULL);
    if (status == RKNN_SUCC) context->outputs_held = 1;
    return status;
}

int mixtile_output(const mixtile_rknn *context, uint32_t index, const float **data, size_t *count) {
    if (context == NULL || data == NULL || count == NULL || !context->outputs_held || index >= context->counts.n_output) {
        return MIXTILE_INVALID_ARGUMENT;
    }
    *data = context->outputs[index].buf;
    *count = context->outputs[index].size / sizeof(float);
    return RKNN_SUCC;
}
