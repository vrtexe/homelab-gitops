# homelab-gitops

What runs inside two Kubernetes clusters: `talos-cluster` at home and `talos-oci` in Oracle Cloud. One Argo CD at home applies this repository to both, a few minutes after a push to `main`. The machines come from [home-lab-infrastructure](https://github.com/vrtexe/home-lab-infrastructure).

| Folder | Content |
|---|---|
| `apps/` | One Argo CD `Application` per program. `root-app-of-apps` reads this folder with all subfolders |
| `apps/oci/` | The same for the cluster in Oracle Cloud |
| `manifests/proxmox/<name>/` | Manifests of the programs at home |
| `manifests/oci/` | Manifests of the cluster in Oracle Cloud, one file per program |

## Rules

- **`main` is live.** Test first with `kubectl apply --dry-run=server -f <file>`.
- **Undo with `git revert`.** Argo CD puts back everything that is changed by hand in a cluster.
- **No secret in this repository, also not encrypted.** Passwords and keys are in OpenBao; an `ExternalSecret` brings them into the cluster.
- **Before you remove a file, look at its `Application`.** With `prune: true`, Argo CD deletes what the file created. Programs with data have no pruning, so that no volume or login disappears by mistake. Removing a file in `apps/` removes the `Application`, and with a finalizer also everything that belongs to it.
- **Do not change the settings and the Deployment of a program in the same commit** when Reloader restarts it. Otherwise it starts twice, and the first start may still see the old settings.
- **Give every image a fixed version.** A policy in both clusters warns about images without one. Renovate proposes new versions once a day as pull requests.

## Before a push that changes a Gatus configuration

There are two: `manifests/proxmox/monitoring/gatus.yaml` checks everything, and `manifests/oci/outside-check.yaml` watches the house from outside. A mistake passes Argo CD, stops that Gatus, and with it its alerts. Load both files in the same version first:

```sh
for f in manifests/proxmox/monitoring/gatus.yaml manifests/oci/outside-check.yaml; do
  echo "$f"
  sed '1,/^  config.yaml: |/d; /^---/,$d; s/^    //' $f |
    timeout 5 docker run --rm -i --network none \
      -e GATUS_CONFIG_PATH=/dev/stdin -e NTFY_TOKEN=tk_test -e BACKUP_CHECK_TOKEN=test -e NTFY_TOPIC=test \
      "$(sed -n 's/^ *image: //p' $f)" 2>&1 | grep -E 'Validated .*endpoints|panic'
done
```

It must print two lines with `Validated` for each file and none with `panic`.
