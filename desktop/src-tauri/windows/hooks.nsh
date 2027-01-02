; PujaPlayer was "37 Player" (com.player37.app) up to shell 2.13.2 (renamed.rs).
; Tauri's installer keys everything on the product's name: the folder it
; installs into, its line in Windows' list of apps, its shortcuts. So this
; installer, run over a 37 Player (by hand, or as the app's own update), would
; leave 37 Player installed beside PujaPlayer, both opening the same libraries.
;
; After PujaPlayer is in place, 37 Player's own uninstaller is run silently.
; It removes the program, its shortcuts and its line in the list of apps, and
; nothing of the person's: the libraries are in their own folders, and the
; settings (%APPDATA%\com.player37.app, which PujaPlayer copies at its first
; start) are only deleted by an uninstall where the person ticks that box,
; which a silent one never does.
;
; Run as the app's update (/UPDATE), Tauri's installer makes no shortcuts,
; since an update keeps the ones it has; here they were 37 Player's and have
; just gone, so PujaPlayer's are made: the Start menu's always, the desktop's
; if 37 Player had one.
;
; Not covered: a 37 Player installed from the .msi (Windows' list holds it
; for all users, and removing it asks for an administrator). PujaPlayer's own
; .msi replaces it (the same upgrade code, tauri.conf.json).
!macro NSIS_HOOK_POSTINSTALL
  Push $R7
  Push $R8
  Push $R9
  Push $0
  ReadRegStr $R8 SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\37 Player" "UninstallString"
  ReadRegStr $R9 SHCTX "Software\player37\37 Player" ""
  ${If} $R8 != ""
  ${AndIf} $R9 != ""
  ${AndIf} $R9 != $INSTDIR
    StrCpy $R7 0
    ${If} ${FileExists} "$DESKTOP\37 Player.lnk"
      StrCpy $R7 1
    ${EndIf}
    ; In place (_?=), so that it is waited for; it then can't delete itself.
    ClearErrors
    ExecWait '$R8 /S _?=$R9' $0
    ${IfNot} ${Errors}
    ${AndIf} $0 = 0
      Delete "$R9\uninstall.exe"
      RMDir "$R9"
      DeleteRegKey SHCTX "Software\player37\37 Player"
      DeleteRegKey /ifempty SHCTX "Software\player37"
      ${If} $UpdateMode = 1
        CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
        !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
        ${If} $R7 = 1
          CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
          !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Pop $0
  Pop $R9
  Pop $R8
  Pop $R7
  !insertmacro P37_AUDIO_OFFER
!macroend

; An uninstall by hand; an update's keeps what the new version writes again.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro P37_AUDIO_WITHDRAW
  ${EndIf}
!macroend

; PujaPlayer offered for audio files (shell 2.17.8; kr37, 2 Jan 2027: Explorer's
; Open with didn't list it): under Open with, and in Settings > Apps > Default
; apps, where a person can choose it for a type. Only offered: no type's own
; default is touched (20 Nov 2026: never taken over unasked). So not by Tauri's
; fileAssociations, whose APP_ASSOCIATE sets the type's default, which is right
; for .37p alone (tauri.windows.conf.json). A file comes on the command line
; (files_in_args).
;
; Only the types WebView2 plays as they are (kr37, 2 Jan 2027: "we only list
; ourself to the OS as a player for files that we can play instantly, without
; converting"): not .aif, .aiff, .aifc, .wma, .caf or .alac, which Import takes
; and converts; nor .webm, which plays but is mostly video.
;
; Three places, as Windows asks: a class of our own (PujaPlayer.Audio) that each
; type names under OpenWithProgids; the program's own entry under Applications,
; for its name there and the types it takes; and its Capabilities, listed in
; RegisteredApplications, which Default apps reads. In the person's own part of
; the registry (SHCTX), as the rest of this installer.
;
; Not in the .msi, which has no such step.
!macro P37_AUDIO_TYPES DO
  !insertmacro ${DO} "mp3"
  !insertmacro ${DO} "m4a"
  !insertmacro ${DO} "m4b"
  !insertmacro ${DO} "aac"
  !insertmacro ${DO} "wav"
  !insertmacro ${DO} "flac"
  !insertmacro ${DO} "ogg"
  !insertmacro ${DO} "oga"
  !insertmacro ${DO} "opus"
  !insertmacro ${DO} "weba"
  !insertmacro ${DO} "mka"
!macroend
!macro P37_AUDIO_TYPE_OFFER EXT
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "PujaPlayer.Audio" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities\FileAssociations" ".${EXT}" "PujaPlayer.Audio"
!macroend
; (The type's own keys stay, empty or not: other programs keep theirs there.)
!macro P37_AUDIO_TYPE_WITHDRAW EXT
  DeleteRegValue SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "PujaPlayer.Audio"
!macroend
!macro P37_AUDIO_OFFER
  WriteRegStr SHCTX "Software\Classes\PujaPlayer.Audio" "" "Audio file"
  WriteRegStr SHCTX "Software\Classes\PujaPlayer.Audio\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\PujaPlayer.Audio\Application" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Classes\PujaPlayer.Audio\Application" "ApplicationIcon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\PujaPlayer.Audio\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities" "ApplicationDescription" "Audio player with a waveform seekbar and playlists"
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities" "ApplicationIcon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  !insertmacro P37_AUDIO_TYPES P37_AUDIO_TYPE_OFFER
  WriteRegStr SHCTX "Software\RegisteredApplications" "${PRODUCTNAME}" "${MANUPRODUCTKEY}\Capabilities"
  !insertmacro UPDATEFILEASSOC
!macroend
!macro P37_AUDIO_WITHDRAW
  DeleteRegValue SHCTX "Software\RegisteredApplications" "${PRODUCTNAME}"
  DeleteRegKey SHCTX "${MANUPRODUCTKEY}\Capabilities"
  !insertmacro P37_AUDIO_TYPES P37_AUDIO_TYPE_WITHDRAW
  DeleteRegKey SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegKey SHCTX "Software\Classes\PujaPlayer.Audio"
  !insertmacro UPDATEFILEASSOC
!macroend
