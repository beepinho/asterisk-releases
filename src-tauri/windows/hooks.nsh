; Asterisk: extra steps for the Windows installer.
;
; Windows keeps its own saved copies of app icons. After an update that changes the icon,
; the desktop shortcut and the taskbar went on showing the old one for good. So at the end
; of every install or update, Windows is told that the shortcuts changed and that its saved
; icons should be drawn again. Nothing else is touched.

!macro NSIS_HOOK_POSTINSTALL
  Push $R9
  ; the shortcuts themselves: "this item changed" (0x2000), given as a path (0x0005)
  System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "$DESKTOP\Asterisk.lnk", p 0)'
  System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "$SMPROGRAMS\Asterisk.lnk", p 0)'
  System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Asterisk.lnk", p 0)'
  ; every place that shows icons: "draw them again" (0x08000000)
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x0000, p 0, p 0)'
  ; and Windows' own tool for refreshing the saved icons (quiet; ignored if it isn't there)
  nsExec::Exec '"$SYSDIR\ie4uinit.exe" -show'
  Pop $R9
  Pop $R9
!macroend
