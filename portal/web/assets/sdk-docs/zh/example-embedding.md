# 智能搜索

打开 **语言应用 → 智能搜索**，点击推荐词或输入自己的问题。结果按余弦相似度从高到低排列。分数可以为负，表示与本次查询的相似程度，不能当作命中概率。

- **搜图片** 用一张 RK1820 卡运行 GME。试试“一杯咖啡”，也可以用最多 7 张 JPEG、PNG 或 WebP 图片替换图库。
- **搜文档** 可以继续用同一个 GME，也可以选择 RK1820 上的 Qwen3-Embedding-0.6B 或 RK3588 上的 MiniLM。最多编辑 7 段文字，每行一段。MiniLM 建议用英文。

可以先点 **加载模型**，为当前图库或段落建立索引，再输入查询。直接点 **搜索** 也能运行。已加载的模型会复用未修改内容的索引。空闲 60 秒、切换模型或离开页面会自动释放，也可以点 **释放模型**。推理时间不含加载时间。未预加载时，MiniLM 按次运行。

## RK1820 检索

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"gme-Qwen2-VL-2B-Instruct","prompt":"A cat","images":["coffee.jpg","chelsea.jpg","bus.jpg"]}' "$BASE/api/rk1820/search"
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"gme-Qwen2-VL-2B-Instruct","prompt":"A child rides a bike.","passages":["A meeting starts soon.","A kid is cycling."]}' "$BASE/api/rk1820/search"
```

在 `results` 中读取原始序号 `index` 和分数 `score`。序号从 0 开始。使用自己的图片时，把示例文件名替换成 `{"media":"BASE64_JPEG"}`。未传会话标识的请求会在结束后立即释放卡。

## RK3588 段落比较

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"sentences":["A child rides a bike.","A kid is cycling.","A meeting starts soon."]}' "$BASE/api/examples/embedding"
```

第一句是查询，每段最多 240 个字符。各候选段落的得分在 `result` 中。
