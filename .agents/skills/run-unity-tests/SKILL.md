---
name: run-unity-tests
description: >-
  Run Unity EditMode and PlayMode tests and compile checks from the command line and read the results. Use after changing C# code in a Unity project.
x-generated-from: skills/unity/run-unity-tests/SKILL.md
---

# Run Unity Tests

## Steps
1. Find the editor version in `ProjectSettings/ProjectVersion.txt` and the matching installed editor.
2. Check the project is not open in an editor (the lock blocks batch mode); if it is, ask the human to close it.
3. Run, for EditMode and then PlayMode:
   `Unity -batchmode -projectPath <dir> -runTests -testPlatform EditMode -testResults <file.xml> -logFile <file.log>`
   Do not add `-quit` together with `-runTests`. Confirm the flags in the docs of that editor version.
4. Read the XML results and the log: compile errors, failed tests, exceptions.
5. Report counts and failing test names. A missing results file is a failed run, not a pass.

## Rules
- The first run in a new worktree reimports `Library/` and can take long; run it in the background.
- Do not touch licence activation or sign-in; the human does that.
