# OS and driver checks

## Check the board

Run these read-only commands on the host. Ignore the `/data` path if you use the default install.

```bash
systemctl is-active docker.service
sudo docker ps -a --filter name=mixtile-ai
sudo docker logs --tail 40 mixtile-ai
df -h / /data
ls -l /dev/dri/
```

## Narrow down the problem

- If the container exited, check logs and disk space. After a normal reboot use `sudo docker start mixtile-ai`.
- If host inference fails, verify chip, runtime and driver versions, then run the [native example](delivery.md).
- For missing accelerators, check `ls -l /dev/pcie-rkep-*` and the host PCIe driver. See [RK1820 setup](rk1820.md).
- For OS installation, choose the correct board in the [Mixtile OS project](https://github.com/mixtile-rockchip/mixtile-os). Save models and user data first.
