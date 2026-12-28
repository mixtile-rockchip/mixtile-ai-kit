# 系统与驱动排查

## 主机自检

在板上执行以下只读检查。未使用外置盘时，忽略 `/data` 路径。

```bash
systemctl is-active docker.service
sudo docker ps -a --filter name=mixtile-ai
sudo docker logs --tail 40 mixtile-ai
df -h / /data
ls -l /dev/dri/
```

## 定位问题

- 容器已退出时，先查看日志和磁盘空间。正常重启后可执行 `sudo docker start mixtile-ai`。
- 主控无法加载模型时，检查芯片、运行库与驱动版本，再用[原生示例](delivery.md)验证。
- 加速卡不可见时，检查 `ls -l /dev/pcie-rkep-*` 和主机 PCIe 驱动。运行库安装见 [RK1820](rk1820.md)。
- 需要重装系统时，按实际板型选择[系统镜像与说明](https://github.com/mixtile-rockchip/mixtile-os)。先保存模型和用户数据。
