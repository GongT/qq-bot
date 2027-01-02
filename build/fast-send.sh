#!/usr/bin/env bash
# 开启 (E)errtrace、(e)errexit、(u)nounset 和 pipefail | inherit_errexit - subshell 继承 errexit | extglob nullglob globstar dotglob: 启用扩展模式、空匹配、递归和隐藏文件 | lastpipe: 在管道中最后一个命令在当前shell中执行 | shift_verbose: 参数shift越界报错
set -Eeuo pipefail
shopt -s inherit_errexit extglob nullglob globstar dotglob lastpipe shift_verbose

cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")"
cd ..

set -a
source .env.vars
set +a

BODY=$(
	cat <<EOF
{
  "kind": "user",
  "markdown": "# 标题\n正文~~~~\n\n*测试*"
}
EOF
)

curl -X POST \
	"--header=Authorization: ${HTTP_PSK}" \
	--json "$BODY" \
	"https://${CF_DOMAIN}/api/send"
