#!/bin/bash
# Self-check for read-only-bash.mjs: allowed reviewer commands exit 0, anything else exits 2.
cd "$(dirname "$0")" || exit 1
HOOK='bun --no-env-file --config=../bin/bunfig.toml read-only-bash.mjs'
pass=0; fail=0
check() { # check <expected-exit> <command>
  out=$(printf '{"tool_input":{"command":%s}}' "$(bun -e 'console.log(JSON.stringify(process.argv.at(-1)))' "$2")" | $HOOK 2>&1)
  got=$?
  if [ "$got" = "$1" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL want=$1 got=$got : $2 :: $out"; fi
}
# allowed
check 0 "git log --oneline -20"
check 0 "git show HEAD~1 --stat"
check 0 "git diff main...HEAD -- src/app.ts"
check 0 "git grep -n 'retryPolicy' -- src"
check 0 "git blame -L 10,20 src/app.ts"
check 0 "git status --short"
check 0 "git ls-files"
check 0 "git rev-parse HEAD"
check 0 "git branch --show-current"
check 0 "git branch -a"
check 0 "rg -n 'foo|bar$' src"
check 0 "rg --files -g '*.ts'"
# writes, other programs, other git commands
check 2 "git checkout main"
check 2 "git commit -m x"
check 2 "git push"
check 2 "git branch -D feature"
check 2 "git branch new-branch"
check 2 "git stash"
check 2 "git reset --hard"
check 2 "git -c core.pager=sh log"
check 2 "git diff --output=/tmp/x"
check 2 "git log --output /tmp/x"
check 2 "git grep -Ovim foo"
check 2 "git grep --open-files-in-pager=sh foo"
check 2 "git diff --ext-diff"
check 2 "rg --pre ./evil.sh foo"
check 2 "rg --pre=./evil.sh foo"
check 2 "/usr/bin/git log"
check 2 "cat file.txt"
check 2 "rm -rf src"
check 2 "FOO=1 git log"
# shell syntax
check 2 "git log | head"
check 2 "git log; rm -rf x"
check 2 "git log && rm x"
check 2 "git log > out.txt"
check 2 "git log \$(rm x)"
check 2 "git log \`rm x\`"
check 2 "rg \"\$HOME\" src"
check 2 "git log
rm x"
check 2 "rg 'unterminated"
check 2 ""
echo "pass=$pass fail=$fail"
[ "$fail" = 0 ]
