---
name: follow-unity-conventions
description: >-
  Rules for changing a Unity project safely - meta files, scenes, prefabs, ScriptableObjects and performance basics. Use before editing code or assets in a Unity project.
x-generated-from: skills/unity/follow-unity-conventions/SKILL.md
---

# Follow Unity Conventions

## Files
- Move or rename an asset together with its `.meta`; never delete or regenerate a `.meta` by hand.
- Do not hand-edit scene or prefab YAML unless the change is small and verified by loading it in Unity.
- One writer per scene or prefab at a time: merge conflicts there are hard to resolve.

## Code
- Game data lives in ScriptableObjects or data files, not in constants inside scripts.
- Simulation logic goes into the engine-free assembly; MonoBehaviours only present and forward input.
- No `Find*` or allocations in per-frame code; pool objects that spawn often.
- Serialized field renames keep `FormerlySerializedAs`.

## Verify
Compile and run tests (`run-unity-tests`). Say what still needs a manual check in the editor.
