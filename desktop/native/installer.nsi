Unicode True
Name "Ink & Blades"
OutFile "${OUTPUT}"
Icon "${ICON}"
UninstallIcon "${ICON}"
InstallDir "$LOCALAPPDATA\Programs\Ink & Blades Native"
RequestExecutionLevel user
SetCompressor lzma
Page directory "" "" CheckInstallDirectory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
LoadLanguageFile "${NSISDIR}\Contrib\Language files\SimpChinese.nlf"

Function CheckInstallDirectory
  ClearErrors
  CreateDirectory "$INSTDIR"
  IfErrors directory_error
  GetTempFileName $0 "$INSTDIR"
  IfErrors directory_error
  Delete "$0"
  IfErrors directory_error

  IfFileExists "$INSTDIR\Ink-Blades.exe" 0 checked
  System::Call 'kernel32::CreateFileW(w "$INSTDIR\Ink-Blades.exe", i 0x40000000, i 0, p 0, i 3, i 0x80, p 0) p.r0'
  IntCmp $0 -1 existing_file_error
  System::Call 'kernel32::CloseHandle(p r0)'
  Goto checked

directory_error:
  MessageBox MB_OK|MB_ICONEXCLAMATION "无法写入所选安装目录：$\r$\n$INSTDIR$\r$\n$\r$\n请选择当前账户可写入的目录，例如：$\r$\n$LOCALAPPDATA\Programs\Ink & Blades Native"
  Abort
existing_file_error:
  MessageBox MB_OK|MB_ICONEXCLAMATION "无法写入现有的 Ink-Blades.exe。请关闭正在运行的 Ink & Blades 后重试。如果仍无法安装，请选择当前账户可写入的目录。"
  Abort
checked:
FunctionEnd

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
