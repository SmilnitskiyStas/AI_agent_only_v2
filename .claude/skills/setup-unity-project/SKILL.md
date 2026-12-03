---
name: setup-unity-project
description: >-
  Set up a new 2D or 3D Unity project - editor version, render pipeline, folders, assemblies, Git and LFS. Use when creating the game project.
x-generated-from: skills/unity/setup-unity-project/SKILL.md
---

# Setup Unity Project

## Steps
1. Choose the editor version with the human (prefer a current LTS among the installed ones) and record it.
2. Confirm 2D or 3D and the platforms, then create a URP project from the matching template. The human creates it in Unity Hub if it cannot be done from the command line.
3. Layout: `Assets/_Project/{Art,Audio,Data,Prefabs,Scenes,Scripts,Settings,Tests}`.
4. Assembly definitions: game core (no engine references), game, UI, editor tools, tests.
5. Editor settings: visible meta files, force text serialization.
6. Git: ignore `Library/`, `Temp/`, `Obj/`, `Logs/`, `UserSettings/`, builds; Git LFS for models, textures and sprites,
   audio and video before the first such file is committed; configure UnityYAMLMerge for scenes and prefabs.
7. Verify: the project opens or compiles in batch mode without errors and one sample test passes.

## Rules
- Add a package only with a reason; no paid assets without the human's approval.
