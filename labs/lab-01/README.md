# AIP444 Fall 2026 - Lab 01
Student: Victoria Friesner\
ID: 116534249

## Output
### Normal Mode
**Changed normal mode to compare the two AI results**

PS D:\Seneca\Term 6\AIP444NBB\aip444\labs\lab-01> node --env-file=.env .\git-cm.js\
◇ injected env (0) from `..\..\.env`\
✅ Diff found: 785 characters

NORMAl MODE

Model 1 (nvidia/nemotron-3.5-lightning:free):\
feat: support dual model commit message generation

------------------------------

Model 2 (deepseek/deepseek-v4-flash):\
feat: compare commit messages from two models

### Creative Mode
**Updated the README by taking out the previous creative mode output**

PS D:\Seneca\Term 6\AIP444NBB\aip444\labs\lab-01> node --env-file=.env .\git-cm.js --creative\
◇ injected env (0) from `..\..\.env`\
✅ Diff found: 1189 characters

CREATIVE MODE

Model 1 (nvidia/nemotron-3.5-lightning:free):\
✨ feat: enable dual-model commit messages, good sir, the AI outputs doth compare in normal mode

------------------------------

Model 2 (deepseek/deepseek-v4-flash):\
🏰 The knight forsakes creative prose for the plain truth, pitting two AI scribes in fair comparison