# Updates and storage

## Update the container

Open **System Update** in [Settings](http://127.0.0.1:8088/#settings), check for updates and confirm. The host systemd service reads the GitHub release, pulls the specified image and replaces the container. Expect a brief disconnect. The installer tries to restore the previous container if the new one fails its health check.

Run `git pull --ff-only && ./install.sh` in the checkout on the host to refresh the installer and systemd units as well. After a board reboot, start the portal with `sudo docker start mixtile-ai`.

## Find persistent data

| First installation | Project data and models on the host |
| --- | --- |
| `./install.sh` | `/var/lib/mixtile-ai/data/project` |
| `./install.sh --data-root /data` | `/data/mixtile-ai/project` |

Both map to `/data/project` in the container. Updates reuse the directory. Mount external storage before installation and startup. Changing `--data-root` later does not migrate data. Chat history lives in the browser’s local storage.

## Check update status

```bash
sudo docker ps -a --filter name=mixtile-ai
sudo systemctl is-active mixtile-ai-update.path
sudo journalctl -u mixtile-ai-update.service -n 20 --no-pager
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/system-update"
```

Check `running_version`, `stage` and `latest`. Retry shortly if the feed still returns the previous release immediately after publication. For disabled web updates, check that the host was installed using the repository script.
