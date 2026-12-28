# 更新与数据目录

## 更新容器

在[设置](http://127.0.0.1:8088/#settings)打开系统更新，检查版本并确认升级。网页提交请求，主机的 systemd 服务检查 GitHub Release，拉取指定镜像并替换容器。页面会短暂断开。新容器健康检查失败时，安装器尝试恢复旧容器。

也可在主机的仓库目录执行 `git pull --ff-only && ./install.sh`，同步更新安装脚本和 systemd 单元。更新后重启开发板时，用 `sudo docker start mixtile-ai` 启动应用。

## 数据存放位置

| 首次安装方式 | 主机上的模型和项目数据 |
| --- | --- |
| `./install.sh` | `/var/lib/mixtile-ai/data/project` |
| `./install.sh --data-root /data` | `/data/mixtile-ai/project` |

这两种方式在容器中都对应 `/data/project`。更新会复用原目录。外置盘需在安装及启动前挂载。后续更换 `--data-root` 不会迁移数据。浏览器对话历史保存在当前浏览器的本地存储。

## 检查更新状态

```bash
sudo docker ps -a --filter name=mixtile-ai
sudo systemctl is-active mixtile-ai-update.path
sudo journalctl -u mixtile-ai-update.service -n 20 --no-pager
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/system-update"
```

核对 `running_version`、`stage` 和 `latest`。新版本刚发布时若仍返回旧版本，稍后重试。未启用网页更新时，检查主机是否使用仓库安装脚本。
