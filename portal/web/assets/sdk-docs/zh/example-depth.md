# 单目深度估计

在 RK3588 下载 Depth Anything V2 Small。先用样图检查前景与背景的相对远近。结果是可视化的相对深度，颜色不能直接换算为米。

## 使用样图，保存深度图

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{}' "$BASE/api/examples/depth" -o depth.jpg
```

## 换成自己的图片

替换当前目录的 `photo.jpg`。接口接受 JPEG、PNG、WebP，单图最多 6 MiB、1200 万像素。请求类型需匹配文件。

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: image/jpeg' --data-binary @photo.jpg \
  "$BASE/api/examples/depth" -o depth-custom.jpg
```
