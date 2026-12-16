; Print Calc Pro 3.1 - one-file installer for the Electron app.
; Built on Linux with makensis (no Wine needed). Per-user: no admin prompt.
; Data lives in %APPDATA%\PrintCalcPro\data and is NEVER touched by
; install, upgrade or uninstall.
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 32

!define APP_NAME   "Print Calc Pro"
!define APP_EXE    "Print Calc Pro.exe"
!define VERSION    "3.2.0"
!define SRC        "..\dist-installer\win-unpacked"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PrintCalcPro"

!include "MUI2.nsh"
!include "LogicLib.nsh"

Name "${APP_NAME}"
OutFile "..\dist-installer\PrintCalcPro-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\PrintCalcPro"
InstallDirRegKey HKCU "Software\PrintCalcPro" "InstallDir"
RequestExecutionLevel user
BrandingText "${APP_NAME} ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "FileDescription" "${APP_NAME} installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "${APP_NAME}"

!define MUI_ICON "PrintCalcPro.ico"
!define MUI_UNICON "PrintCalcPro.ico"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "English"

LangString MSG_STOP   ${LANG_ARABIC}  "إغلاق البرنامج لو شغّال…"
LangString MSG_STOP   ${LANG_ENGLISH} "Closing the app if it is running..."
LangString MSG_BACKUP ${LANG_ARABIC}  "أخذ نسخة احتياطية من بياناتك قبل التحديث…"
LangString MSG_BACKUP ${LANG_ENGLISH} "Backing up your data before the update..."
LangString MSG_FILES  ${LANG_ARABIC}  "نسخ ملفات البرنامج…"
LangString MSG_FILES  ${LANG_ENGLISH} "Copying program files..."
LangString MSG_DONE   ${LANG_ARABIC}  "تم التثبيت. بياناتك محفوظة في: $APPDATA\PrintCalcPro\data"
LangString MSG_DONE   ${LANG_ENGLISH} "Installed. Your data is kept in: $APPDATA\PrintCalcPro\data"
LangString MSG_KEEP   ${LANG_ARABIC}  "تم حذف البرنامج. بياناتك لسه محفوظة في: $APPDATA\PrintCalcPro\data"
LangString MSG_KEEP   ${LANG_ENGLISH} "Program removed. Your data is still kept in: $APPDATA\PrintCalcPro\data"

Function CloseApp
  ; Polite close first (the app then stops its own server cleanly),
  ; then force whatever is left (the server child has the same exe name).
  nsExec::Exec 'taskkill /IM "${APP_EXE}"'
  Pop $0
  ${If} $0 == 0
    Sleep 5000
  ${EndIf}
  nsExec::Exec 'taskkill /F /IM "${APP_EXE}"'
  Pop $0
FunctionEnd

Section "Install"
  DetailPrint "$(MSG_STOP)"
  Call CloseApp

  ; Pre-upgrade backup (only when a previous install and a database exist).
  ${If} ${FileExists} "$INSTDIR\${APP_EXE}"
  ${AndIf} ${FileExists} "$APPDATA\PrintCalcPro\data\print-calc-pro.sqlite"
    DetailPrint "$(MSG_BACKUP)"
    System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1")'
    nsExec::Exec '"$INSTDIR\${APP_EXE}" "$INSTDIR\resources\app\server\backup-now.js" --data-dir "$APPDATA\PrintCalcPro\data" backup-auto "$APPDATA\PrintCalcPro\data\backups" pre-upgrade-${VERSION}'
    Pop $0
    System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "")'
  ${EndIf}

  DetailPrint "$(MSG_FILES)"
  ; Clean old program files (never the data folder, which is elsewhere).
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  SetOutPath "$INSTDIR\tools"
  File "tools\verify-install.ps1"
  SetOutPath "$INSTDIR"

  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\PrintCalcPro" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\PrintCalcPro" "Version" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  DetailPrint "$(MSG_DONE)"
SectionEnd

Function .onInstSuccess
  ${IfNot} ${Silent}
    Exec '"$INSTDIR\${APP_EXE}"'
  ${EndIf}
FunctionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM "${APP_EXE}"'
  Pop $0
  ${If} $0 == 0
    Sleep 5000
  ${EndIf}
  nsExec::Exec 'taskkill /F /IM "${APP_EXE}"'
  Pop $0
  Delete "$DESKTOP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\PrintCalcPro"
  DetailPrint "$(MSG_KEEP)"
SectionEnd
