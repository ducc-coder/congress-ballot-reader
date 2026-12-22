#!/bin/sh
# Builds extension/content.js and snippet/judge-ranks-snippet.js from src/.
set -e
cd "$(dirname "$0")/src"

# What both need: reading the ranks and drawing them.
shared="core.js rr.js cell-styles.js view.js glue.js"
extension_only="career.js feedback.js prep.js records.js bar-styles.js ui.js"

{
  echo '// Congress Ballot Reader for Tabroom. Everything runs in your browser; nothing is sent anywhere.'
  echo '(() => {'
  cat $shared $extension_only
  echo '})();'
} > ../extension/content.js

{
  echo '(async () => {'
  cat $shared
  echo 'await fillJudgeRanks();'
  echo '})();'
} > ../snippet/judge-ranks-snippet.js

echo built
