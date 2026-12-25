# homelab-gitops

## Before a push that changes gatus.yaml

A mistake in the Gatus configuration passes Argo CD, stops Gatus, and with it all alerts. Load the file in the same version first:

```sh
f=manifests/proxmox/monitoring/gatus.yaml
sed '1,/^  config.yaml: |/d; /^---/,$d; s/^    //' $f |
  timeout 5 docker run --rm -i --network none \
    -e GATUS_CONFIG_PATH=/dev/stdin -e NTFY_TOKEN=tk_test -e BACKUP_CHECK_TOKEN=test \
    "$(sed -n 's/^ *image: //p' $f)" 2>&1 | grep -E 'Validated .*endpoints|panic'
```

It must print two lines with `Validated` and none with `panic`.
