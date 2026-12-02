; Custom NSIS hooks (picked up by electron-builder as build/installer.nsh).
; The stock installer shows only a progress bar; these hooks print the current stage above it
; and keep the list of finished stages visible. Keep this file UTF-8 with BOM (Cyrillic text).

; _CHECK_APP_RUNNING needs these; electron-builder skips them when customCheckAppRunning is defined.
!include "getProcessInfo.nsh"
Var pid

!macro installerStep TEXT
  SetDetailsPrint both
  DetailPrint "${TEXT}"
  SetDetailsPrint none
!macroend

!macro customHeader
  ShowInstDetails show
  !ifdef BUILD_UNINSTALLER
    ShowUninstDetails show
  !endif
!macroend

; an in-app update (--updated) keeps the existing install mode instead of asking again
!macro customInstallMode
  ${if} ${isUpdated}
    ${if} $hasPerUserInstallation == "1"
      StrCpy $isForceCurrentInstall "1"
    ${elseif} $hasPerMachineInstallation == "1"
      StrCpy $isForceMachineInstall "1"
    ${endif}
  ${endif}
!macroend

; runs right before the previous version is removed
!macro customCheckAppRunning
  !insertmacro installerStep "Перевірка, чи закрито застосунок..."
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
  !ifdef BUILD_UNINSTALLER
    !insertmacro installerStep "Видалення файлів застосунку..."
  !else
    !insertmacro installerStep "Видалення старих файлів попередньої версії..."
  !endif
!macroend

; runs after the old uninstaller finished; replaces the stock error check, so it is repeated here
!macro customUnInstallCheck
  ${if} ${Errors}
    !insertmacro installerStep "Не вдалося запустити видалення попередньої версії."
  ${elseif} $R0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0"
    SetErrorLevel 2
    Quit
  ${endif}
  !insertmacro installerStep "Встановлення нових файлів (розпакування)..."
!macroend

; runs right after the new files are extracted
!macro customFiles_x64
  !insertmacro installerStep "Реєстрація застосунку та створення ярликів..."
!macroend

!macro customInstall
  !insertmacro installerStep "Встановлення завершено."
!macroend
