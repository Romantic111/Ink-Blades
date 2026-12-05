Unicode True
Name "Ink & Blades"
OutFile "${OUTPUT}"
Icon "${ICON}"
UninstallIcon "${ICON}"
InstallDir "$LOCALAPPDATA\Programs\Ink & Blades Native"
RequestExecutionLevel user
SetCompressor lzma
Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
LoadLanguageFile "${NSISDIR}\Contrib\Language files\SimpChinese.nlf"

Section
  SetOutPath "$INSTDIR"
  File "${CLIENT}"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Ink & Blades Native.lnk" "$INSTDIR\Ink-Blades.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InkBladesNative" "DisplayName" "Ink & Blades"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InkBladesNative" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InkBladesNative" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\Ink & Blades Native.lnk"
  Delete "$INSTDIR\Ink-Blades.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InkBladesNative"
SectionEnd
