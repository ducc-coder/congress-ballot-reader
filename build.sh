#!/bin/sh
# Builds extension/content.js and snippet/judge-ranks-snippet.js from src/.
set -e
cd "$(dirname "$0")"
{ echo '// Congress Ballot Reader for Tabroom. Everything runs in your browser; nothing is sent anywhere.'
  echo '(() => {'
  sed '/^if(typeof module/d' src/core.js
  cat src/rr.js src/view.js src/glue.js src/season.js src/feedback.js src/prep.js src/records.js src/ui.js
  echo '})();'; } > extension/content.js
{ echo '(async () => {'
  sed '/^if(typeof module/d' src/core.js
  cat src/rr.js src/view.js src/glue.js
  echo 'await run();'
  echo '})();'; } > snippet/judge-ranks-snippet.js
echo built
