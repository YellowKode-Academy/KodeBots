; The Windows installer of KodeBots, built by scripts/build-release.mjs with Inno Setup 6.3 or newer.
; This file is UTF-8 with a byte order mark, so every Inno Setup reads the accents below the same way.
; Two clicks (Install, then Finish): it installs for the current user only (no administrator),
; puts the icon on the Desktop and in the Start menu, and offers to open KodeBots. The owner's
; bots, notes and history live in the .kodebots folder of the user folder and are never touched
; here, also when uninstalling. The one thing removed there is what a KodeBots that had to be
; closed in the middle of a task left behind: the connection files of that task, which hold
; credentials in clear and which KodeBots itself removes the next time it starts.

; An older Inno Setup would stop further down with an error that does not say why.
#if Ver < EncodeVer(6,3,0)
  #error This script needs Inno Setup 6.3 or newer.
#endif

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef Stage
  #error Stage (the folder with the staged app) was not given
#endif
#ifndef OutDir
  #define OutDir "."
#endif
#ifndef OutName
  #define OutName "KodeBots-Setup"
#endif

[Setup]
AppId={{7E0B3C44-9A52-4D1B-8E6F-2C7A5D913F10}
AppName=KodeBots
AppVersion={#AppVersion}
AppVerName=KodeBots {#AppVersion}
AppPublisher=YellowKode Academy
AppPublisherURL=https://github.com/YellowKode-Academy/KodeBots
AppSupportURL=https://github.com/YellowKode-Academy/KodeBots/issues
DefaultDirName={localappdata}\Programs\KodeBots
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
ShowLanguageDialog=auto
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir={#OutDir}
OutputBaseFilename={#OutName}
SetupIconFile={#Stage}\dist\kodebots.ico
UninstallDisplayIcon={app}\dist\kodebots.ico
UninstallDisplayName=KodeBots
; A KodeBots that is open holds its own files. Windows cannot close it by itself (it has no window of
; its own to send "close" to), so the code at the end of this file asks the owner and closes it.
CloseApplications=no

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[CustomMessages]
en.OpenNow=Open KodeBots now
es.OpenNow=Abrir KodeBots ahora
pt.OpenNow=Abrir o KodeBots agora
en.IsOpen=KodeBots is open and has to be closed to continue. If a bot is working right now, choose No, wait for it to finish and try again.%n%nClose KodeBots now?
es.IsOpen=KodeBots está abierto y hay que cerrarlo para continuar. Si un bot está trabajando ahora, elige No, espera a que termine e inténtalo de nuevo.%n%n¿Cerrar KodeBots ahora?
pt.IsOpen=O KodeBots está aberto e precisa ser fechado para continuar. Se um bot estiver trabalhando agora, escolha Não, espere ele terminar e tente de novo.%n%nFechar o KodeBots agora?
en.StillOpen=KodeBots is still open, so nothing was changed. In KodeBots, open Settings, then Computer, click Close KodeBots, and try again.
es.StillOpen=KodeBots sigue abierto, así que no se cambió nada. En KodeBots, abre Ajustes, luego Computadora, haz clic en Cerrar KodeBots e inténtalo de nuevo.
pt.StillOpen=O KodeBots continua aberto, então nada foi alterado. No KodeBots, abra Ajustes, depois Computador, clique em Fechar o KodeBots e tente de novo.
en.OtherThings=The folder chosen for the installation already holds other files, and KodeBots does not install over them. Nothing was changed. Choose an empty folder.
es.OtherThings=La carpeta elegida para la instalación ya tiene otros archivos, y KodeBots no se instala sobre ellos. No se cambió nada. Elige una carpeta vacía.
pt.OtherThings=A pasta escolhida para a instalação já tem outros arquivos, e o KodeBots não se instala por cima deles. Nada foi alterado. Escolha uma pasta vazia.
en.DataStays=KodeBots was removed. Your bots, notes and history are still in the .kodebots folder of your user folder, in case you install it again. To remove them too, delete that folder.
es.DataStays=KodeBots fue eliminado. Tus bots, notas e historial siguen en la carpeta .kodebots de tu carpeta de usuario, por si lo instalas de nuevo. Para quitarlos también, elimina esa carpeta.
pt.DataStays=O KodeBots foi removido. Seus bots, notas e histórico continuam na pasta .kodebots da sua pasta de usuário, caso você instale de novo. Para excluir isso também, exclua essa pasta.

[InstallDelete]
; Files of an older version (the screens are built with a new name at each version). Only the app's own
; folders, and only where a KodeBots is: a folder given with /DIR= that holds something else is refused below.
Type: filesandordirs; Name: "{app}\dist"; Check: IsKodeBots
Type: filesandordirs; Name: "{app}\bin"; Check: IsKodeBots
Type: filesandordirs; Name: "{app}\runtime"; Check: IsKodeBots

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\KodeBots"; Filename: "{app}\runtime\node.exe"; Parameters: """{app}\bin\kodebots.mjs"" --from-icon"; WorkingDir: "{app}"; IconFilename: "{app}\dist\kodebots.ico"; Comment: "KodeBots"; Flags: runminimized; Check: WantShortcuts
Name: "{autodesktop}\KodeBots"; Filename: "{app}\runtime\node.exe"; Parameters: """{app}\bin\kodebots.mjs"" --from-icon"; WorkingDir: "{app}"; IconFilename: "{app}\dist\kodebots.ico"; Comment: "KodeBots"; Flags: runminimized; Check: WantShortcuts

[Run]
Filename: "{app}\runtime\node.exe"; Parameters: """{app}\bin\kodebots.mjs"" --from-icon"; WorkingDir: "{app}"; Description: "{cm:OpenNow}"; Flags: postinstall nowait skipifsilent runminimized

[Code]
// True when the folder of the installation already is a KodeBots.
function IsKodeBots: Boolean;
begin
  Result := FileExists(ExpandConstant('{app}\bin\kodebots.mjs')) and FileExists(ExpandConstant('{app}\runtime\node.exe'));
end;

// True when the folder of the installation holds files that are not a KodeBots (a folder given with /DIR=).
function HoldsOtherThings: Boolean;
var
  Found: TFindRec;
begin
  Result := False;
  if IsKodeBots then Exit;
  if FindFirst(ExpandConstant('{app}\*'), Found) then
  try
    repeat
      if (Found.Name <> '.') and (Found.Name <> '..') then Result := True;
    until Result or not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

// A KodeBots closed in the middle of a task could not remove the connection files of that task,
// which hold credentials in clear. They are of no use to anybody after it: removed here.
procedure ClearRunFiles;
var
  Found: TFindRec;
  Dir: String;
begin
  Dir := ExpandConstant('{%USERPROFILE}\.kodebots\run\');
  if FindFirst(Dir + '*.mcp.json', Found) then
  try
    repeat
      if CompareText(Found.Name, 'empty.mcp.json') <> 0 then DeleteFile(Dir + Found.Name);
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

// "/SHORTCUTS=no" on the command line installs without the two icons (for a test, or for whoever sets up many computers).
function WantShortcuts: Boolean;
begin
  Result := CompareText(ExpandConstant('{param:SHORTCUTS|yes}'), 'no') <> 0;
end;

// The Node.js inside this installation runs KodeBots and nothing else, so a program running
// from that exact file is KodeBots (or something KodeBots started). Returns how many there are;
// with Stop, closes them.
function RunningCopies(Stop: Boolean): Integer;
var
  Locator, Services, Found, Proc: Variant;
  Own, Where: String;
  I: Integer;
begin
  Result := 0;
  Own := ExpandConstant('{app}\runtime\node.exe');
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Services := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Services.ExecQuery('SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE Name = "node.exe"');
    for I := 0 to Found.Count - 1 do
    begin
      Proc := Found.ItemIndex(I);
      Where := '';
      if not VarIsNull(Proc.ExecutablePath) then Where := Proc.ExecutablePath;
      if CompareText(Where, Own) = 0 then
      begin
        Result := Result + 1;
        if Stop then Proc.Terminate();
      end;
    end;
  except
    // The list of programs could not be read: Setup goes on and names the file it cannot replace, if any.
  end;
end;

// True when no KodeBots is running from this installation, after asking the owner to close one that is.
function CloseKodeBots: Boolean;
var
  Tries: Integer;
begin
  Result := True;
  if RunningCopies(False) = 0 then Exit;
  // Without a person to ask (a silent run), the answer is yes: whoever started it asked for the installation.
  if SuppressibleMsgBox(CustomMessage('IsOpen'), mbConfirmation, MB_YESNO, IDYES) <> IDYES then
  begin
    Result := False;
    Exit;
  end;
  RunningCopies(True);
  for Tries := 1 to 40 do
  begin
    if RunningCopies(False) = 0 then Break;
    Sleep(250);
  end;
  Result := RunningCopies(False) = 0;
  if Result then
  begin
    ClearRunFiles;
    // Windows lets go of the files of a closed program a moment after it is gone.
    Sleep(500);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if HoldsOtherThings then Result := CustomMessage('OtherThings')
  else if not CloseKodeBots then Result := CustomMessage('StillOpen');
end;

function InitializeUninstall: Boolean;
begin
  Result := CloseKodeBots;
  if not Result then SuppressibleMsgBox(CustomMessage('StillOpen'), mbError, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent then
    MsgBox(CustomMessage('DataStays'), mbInformation, MB_OK);
end;
