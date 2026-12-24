; Inno owns the wizard and uninstall entry.
; Program files are owned by the manifest, not a wildcard uninstall rule.
#define ProductName "AE MCP Studio"
#define AppKey "AEMCPStudioX64"
[Setup]
AppId={#AppKey}
AppName={#ProductName}
AppVerName={#ProductName} {#Version}
AppPublisher=Panlus
AppVersion={#Version}
VersionInfoVersion={#Version}.0
VersionInfoDescription={#ProductName} {#Version} (Windows x64)
UninstallDisplayName={#ProductName} {#Version} (x64)
PrivilegesRequired=lowest
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
DefaultDirName={localappdata}\Programs\AE MCP Studio
DisableDirPage=no
DisableProgramGroupPage=yes
DisableWelcomePage=no
UsePreviousTasks=no
ShowLanguageDialog=yes
WizardStyle=modern
SetupMutex=AEMCPStudioX64Setup
Compression=lzma2/fast
SolidCompression=yes
CloseApplications=no
RestartApplications=no
AllowCancelDuringInstall=no
DirExistsWarning=no
AllowNetworkDrive=no
AllowRootDirectory=no
ExtraDiskSpaceRequired=500000000
ChangesAssociations=no

[Languages]
Name: "zh"; MessagesFile: "compiler:Default.isl,zh-CN.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[LangOptions]
; Apply a CJK-capable UI font across BOTH Chinese and English wizards so Chinese
; install paths render without tofu boxes in DirEdit, ReadyMemo, and OutputMemo
; even when Windows Sandbox lacks GDI Segoe UI FontLink fallback.
DialogFontName=Microsoft YaHei UI
DialogFontSize=9
WelcomeFontName=Microsoft YaHei UI
WelcomeFontSize=14

[Messages]
zh.SetupWindowTitle=AE MCP Studio {#Version}
en.SetupWindowTitle=AE MCP Studio {#Version}
zh.WelcomeLabel1=AE MCP Studio {#Version}%nWindows x64
en.WelcomeLabel1=AE MCP Studio {#Version}%nWindows x64
zh.WelcomeLabel2=开始前，请保存工程并退出 After Effects 和正在使用 AE MCP Studio 的 AI 客户端。%n%n首次安装请选择空目录。以后可在同一目录修复或升级。%n%n安装程序会为当前用户启用 CEP 调试模式，链接面板和技能手册。程序已内置 Node.js，无需另装 Node.js 或 Git。安装后可复制接入指令配置 AI 客户端。
en.WelcomeLabel2=Save your work and quit After Effects and any AI client using AE MCP Studio.%n%nChoose an empty folder for a first install. Use the same folder for repairs and upgrades.%n%nSetup enables CEP debug mode and links the panel and skill for your Windows account. Node.js is included. No Git installation is needed. After setup, copy the connection instructions to your AI client.
en.SelectDirLabel3=Choose an installation folder. Do not select a source repository, an existing application folder, or a personal documents folder.
en.SelectTasksLabel2=Select this option only when switching from an existing source setup. Your original links will be restored on uninstall.
zh.FinishedHeadingLabel=AE MCP Studio {#Version}
en.FinishedHeadingLabel=AE MCP Studio {#Version}
en.ButtonInstall=&Install or Repair

[CustomMessages]
zh.RemoveInternal=检测到 AE MCP Studio 内部测试版。请先在 Windows「设置 → 应用 → 已安装的应用」中卸载名称含 Internal 的版本，再重新运行此安装程序。
en.RemoveInternal=An internal build of AE MCP Studio is installed. Open Windows Settings > Apps > Installed apps, uninstall the entry marked Internal, then run this installer again.
zh.SwitchLinksTask=允许切换已识别的 AE MCP Studio 面板与技能链接（保留原目录，卸载时还原）
en.SwitchLinksTask=Switch existing AE MCP Studio panel and skill links (keeps originals, restores on uninstall)
zh.IconCheck=检测安装
en.IconCheck=Verify Installation
zh.IconMigrate=导入旧版数据
en.IconMigrate=Import Legacy Data
zh.SameDirRequired=请在原安装位置修复或升级。如需更换目录，请先卸载当前版本：
en.SameDirRequired=Repair or upgrade in the existing directory. To change locations, uninstall the current version first:
zh.PreparingCheck=正在核对程序、链接和运行环境，请稍候…
en.PreparingCheck=Verifying program files, links, and bundled runtime, please wait...
zh.ActionFailed=操作失败 (%1, %2)。请检查路径、权限及文件占用。
en.ActionFailed=Operation failed (%1, %2). Check path permissions and whether files are in use.
zh.CommitRetryHint=请保留安装目录，关闭占用程序后重新运行同一安装包。
en.CommitRetryHint=Keep the installation folder, close any running host or AI client, and re-run this installer.
zh.IncompleteHeading=安装未完成
en.IncompleteHeading=Installation Incomplete
zh.SummaryInstalled=已安装
en.SummaryInstalled=Installed
zh.SummaryUpgraded=已升级
en.SummaryUpgraded=Upgraded
zh.SummaryRepaired=已检测并修复
en.SummaryRepaired=Verified and repaired
zh.SummaryResumed=已恢复安装
en.SummaryResumed=Installation resumed
zh.FinishedGuide=请手动启动 After Effects → 窗口 → 扩展 → AE MCP Studio。%n日常接入与版本检查均可在 AE 面板完成，也可从开始菜单检测安装或导入旧版数据。
en.FinishedGuide=Open After Effects -> Window -> Extensions -> AE MCP Studio.%nClient setup and update checks are available inside the AE panel, or verify/import data from the Start Menu.
zh.CopyPromptBtn=复制 AI 接入指令
en.CopyPromptBtn=Copy AI setup prompt
zh.CopyJsonBtn=复制 MCP 配置 (JSON)
en.CopyJsonBtn=Copy MCP config (JSON)
zh.JsonScopeHint=使用 mcpServers 的客户端可复制 JSON 配置。其他客户端请复制 AI 接入指令。
en.JsonScopeHint=Use the JSON config for clients with mcpServers. For other clients, copy the AI setup prompt.
zh.CopiedPromptFeedback=✓ 已复制 AI 接入指令到剪贴板。发给本地 AI 助手即可按当前客户端格式合并配置。
en.CopiedPromptFeedback=✓ Copied AI setup prompt to clipboard. Paste it into your AI client to merge the configuration.
zh.CopiedJsonFeedback=✓ 已复制 MCP 配置 (JSON)。适用于采用 mcpServers 的客户端；其他格式请按客户端要求合并。
en.CopiedJsonFeedback=✓ Copied MCP config (JSON). Fits clients using mcpServers; merge other formats per client docs.
zh.CopyFailedFeedback=未能写入或校验系统剪贴板，请直接在下方文本框全选并复制。
en.CopyFailedFeedback=Could not verify clipboard contents. Select and copy the text from the box below.
zh.RepairBeforeUninstall=维护文件已缺失或损坏，请先重新运行安装包修复后再卸载。
en.RepairBeforeUninstall=Maintenance files are missing or damaged. Re-run the installer to repair before uninstalling.

[Tasks]
Name: switchlinks; Description: "{cm:SwitchLinksTask}"; Flags: unchecked

[Files]
Source: "{#Stage}\*"; DestDir: "{tmp}\payload"; Flags: dontcopy recursesubdirs

[Icons]
Name: "{userprograms}\AE MCP Studio\{cm:IconCheck}"; Filename: "{app}\检测安装.cmd"; WorkingDir: "{app}"
Name: "{userprograms}\AE MCP Studio\{cm:IconMigrate}"; Filename: "{app}\导入旧版数据.cmd"; WorkingDir: "{app}"

[Code]
var
  Extracted, Pending, CommitFailed: Boolean;
  OutputMemo, VerifyMemo: TMemo;
  CopyHintLabel: TNewStaticText;
  BtnCopyPrompt, BtnCopyJson: TNewButton;
  Summary, UIFontName: String;

function SetEnvironmentVariable(Name, Value: String): Boolean;
  external 'SetEnvironmentVariableW@kernel32.dll stdcall';

function OpenClipboard(WndNewOwner: HWND): Boolean;
  external 'OpenClipboard@user32.dll stdcall';

function EmptyClipboard: Boolean;
  external 'EmptyClipboard@user32.dll stdcall';

function CloseClipboard: Boolean;
  external 'CloseClipboard@user32.dll stdcall';

function IsEn: Boolean;
begin
  Result := ActiveLanguage = 'en';
end;

function InitializeSetup: Boolean;
begin
  { Both installers manage the same per-user CEP and skill links. }
  Result := not RegKeyExists(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\AEMCPStudioInternalX64_is1');
  if not Result then
    SuppressibleMsgBox(CustomMessage('RemoveInternal'), mbError, MB_OK, IDOK);
end;

function ResolveUIFont: String;
begin
  if FontExists('Microsoft YaHei UI') then
    Result := 'Microsoft YaHei UI'
  else if FontExists('Microsoft YaHei') then
    Result := 'Microsoft YaHei'
  else
    Result := WizardForm.Font.Name;
end;

procedure InitializeWizard;
begin
  UIFontName := ResolveUIFont;
  WizardForm.Font.Name := UIFontName;
  WizardForm.WelcomeLabel1.Font.Name := UIFontName;
  WizardForm.WelcomeLabel2.Font.Name := UIFontName;
  WizardForm.DirEdit.Font.Name := UIFontName;
  WizardForm.ReadyMemo.Font.Name := UIFontName;
  WizardForm.PreparingLabel.Font.Name := UIFontName;
  WizardForm.FinishedHeadingLabel.Font.Name := UIFontName;
  WizardForm.FinishedLabel.Font.Name := UIFontName;
end;

procedure CleanNodeEnv;
begin
  SetEnvironmentVariable('NODE_OPTIONS', '');
  SetEnvironmentVariable('NODE_PATH', '');
  SetEnvironmentVariable('NODE_COMPILE_CACHE', '');
  SetEnvironmentVariable('NODE_V8_COVERAGE', '');
  if IsEn then SetEnvironmentVariable('AE_STUDIO_LANG', 'en')
  else SetEnvironmentVariable('AE_STUDIO_LANG', 'zh');
  SetEnvironmentVariable('AE_STUDIO_PROGRAMS_DIR', ExpandConstant('{userprograms}'));
end;

function LocalizeSummary(Raw: String): String;
begin
  Result := Raw;
  if not IsEn then Exit;
  if (Raw = '已安装') or (Raw = 'Installed') then Result := CustomMessage('SummaryInstalled')
  else if (Raw = '已升级') or (Raw = 'Upgraded') then Result := CustomMessage('SummaryUpgraded')
  else if (Raw = '已检测并修复') or (Raw = 'Verified and repaired') then Result := CustomMessage('SummaryRepaired')
  else if (Raw = '已恢复安装') or (Raw = 'Installation resumed') then Result := CustomMessage('SummaryResumed');
end;

function IsNormalCommitMsg(const Msg: String): Boolean;
begin
  Result := (Msg = '已完成') or (Msg = 'Completed');
end;

function IsNormalRemoveMsg(const Msg: String): Boolean;
begin
  Result := (Msg = '已卸载') or (Msg = 'Uninstalled');
end;

function CallHelper(Action, Option: String; var Msg: String): Boolean;
var
  Bin, Script, Receipt, Args: String;
  Code, I: Integer;
  Lines: TArrayOfString;
begin
  CleanNodeEnv;
  if IsUninstaller then begin
    Bin := ExpandConstant('{tmp}\ae-node.exe');
    Script := ExpandConstant('{tmp}\maintain.cjs');
  end else begin
    Bin := ExpandConstant('{tmp}\payload\runtime\node.exe');
    Script := ExpandConstant('{tmp}\payload\scripts\installer\maintain.cjs');
  end;
  Receipt := ExpandConstant('{tmp}\result-') + Action + '.txt';
  DeleteFile(Receipt);
  Args := '--no-global-search-paths "' + Script + '" ' + Action + ' "' +
    ExpandConstant('{app}') + '" "' + Receipt + '" ' + Option;
  Result := Exec(Bin, Args, ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, Code);
  Result := Result and (Code = 0);
  Msg := '';
  if LoadStringsFromFile(Receipt, Lines) then begin
    for I := 0 to GetArrayLength(Lines) - 1 do begin
      if I > 0 then Msg := Msg + #13#10;
      Msg := Msg + Lines[I];
    end;
  end;
  if (not Result) and (Msg = '') then
    Msg := FmtMessage(CustomMessage('ActionFailed'), [Action, IntToStr(Code)]);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Previous, Option: String;
begin
  Result := '';
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#AppKey}_is1',
    'Inno Setup: App Path', Previous) and (CompareText(Previous, ExpandConstant('{app}')) <> 0) then begin
    Result := CustomMessage('SameDirRequired');
    if IsEn then Result := Result + ' ';
    Result := Result + Previous;
    Exit;
  end;
  WizardForm.PreparingLabel.Caption := CustomMessage('PreparingCheck');
  if not Extracted then begin
    ExtractTemporaryFiles('{tmp}\payload\*');
    Extracted := True;
  end;
  Option := '';
  if WizardIsTaskSelected('switchlinks') then Option := 'switch';
  Pending := CallHelper('apply', Option, Summary);
  if not Pending then Result := Summary;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var Msg: String;
begin
  if (CurStep = ssPostInstall) and Pending then begin
    { Inno has registered the uninstall entry. Keep a failed commit recoverable
      on retry and never show a successful finish page for it. }
    CommitFailed := not CallHelper('commit', '', Msg);
    Pending := False;
    if CommitFailed then begin
      Summary := Msg + #13#10 + CustomMessage('CommitRetryHint');
      SuppressibleMsgBox(Summary, mbError, MB_OK, IDOK);
    end else if not IsNormalCommitMsg(Msg) then
      SuppressibleMsgBox(Msg, mbInformation, MB_OK, IDOK);
  end;
end;

function GetCustomSetupExitCode: Integer;
begin
  Result := 0;
  if CommitFailed then Result := 10;
end;

procedure DeinitializeSetup;
var Msg: String;
begin
  if Pending then
    if not CallHelper('rollback', '', Msg) then Log(Msg);
end;

procedure ResetCopyFeedback;
begin
  if BtnCopyPrompt <> nil then BtnCopyPrompt.Caption := CustomMessage('CopyPromptBtn');
  if BtnCopyJson <> nil then BtnCopyJson.Caption := CustomMessage('CopyJsonBtn');
  if CopyHintLabel <> nil then begin
    CopyHintLabel.Font.Color := WizardForm.FinishedLabel.Font.Color;
    CopyHintLabel.Caption := CustomMessage('JsonScopeHint');
  end;
end;

function CopyAndVerifyClipboard(const Text: String): Boolean;
begin
  Result := False;
  if (OutputMemo = nil) or (VerifyMemo = nil) or (Text = '') then Exit;
  if OpenClipboard(WizardForm.Handle) then begin
    EmptyClipboard;
    CloseClipboard;
  end;
  OutputMemo.Text := Text;
  OutputMemo.SelectAll;
  SendMessage(OutputMemo.Handle, $0301, 0, 0);
  VerifyMemo.Text := '';
  SendMessage(VerifyMemo.Handle, $0302, 0, 0);
  Result := (VerifyMemo.Text <> '') and (VerifyMemo.Text = OutputMemo.Text);
  VerifyMemo.Text := '';
end;

procedure CopyInfo(Sender: TObject);
var
  Msg, Option: String;
  IsJson: Boolean;
begin
  ResetCopyFeedback;
  IsJson := TNewButton(Sender).Tag = 1;
  if IsJson then Option := 'json' else Option := 'prompt';
  if IsEn then Option := Option + ',en';
  if CallHelper('connection', Option, Msg) and (Msg <> '') then begin
    if CopyAndVerifyClipboard(Msg) then begin
      CopyHintLabel.Font.Color := $2B7A3E;
      if IsJson then begin
        CopyHintLabel.Caption := CustomMessage('CopiedJsonFeedback');
        BtnCopyJson.Caption := '✓ ' + CustomMessage('CopyJsonBtn');
      end else begin
        CopyHintLabel.Caption := CustomMessage('CopiedPromptFeedback');
        BtnCopyPrompt.Caption := '✓ ' + CustomMessage('CopyPromptBtn');
      end;
    end else begin
      CopyHintLabel.Font.Color := $2668B0;
      CopyHintLabel.Caption := CustomMessage('CopyFailedFeedback');
    end;
  end else MsgBox(Msg, mbError, MB_OK);
end;

function AddCopyButton(X, Y, W, H, Kind: Integer; Text: String): TNewButton;
var Btn: TNewButton;
begin
  Btn := TNewButton.Create(WizardForm);
  Btn.Parent := WizardForm.FinishedPage;
  Btn.Font.Name := UIFontName;
  Btn.SetBounds(X, Y, W, H);
  Btn.Caption := Text;
  Btn.Tag := Kind;
  Btn.OnClick := @CopyInfo;
  Result := Btn;
end;

procedure CurPageChanged(CurPageID: Integer);
var
  Left, Width, Gap, BtnW, BtnH, TopY, MemoH: Integer;
begin
  if CurPageID <> wpFinished then Exit;
  if CommitFailed then begin
    WizardForm.FinishedHeadingLabel.Caption := CustomMessage('IncompleteHeading');
    WizardForm.FinishedLabel.Caption := Summary;
    Exit;
  end;
  if OutputMemo <> nil then Exit;

  WizardForm.FinishedLabel.Caption := LocalizeSummary(Summary) + ' · {#BuildId}' + #13#10 + #13#10 +
    CustomMessage('FinishedGuide');
  WizardForm.FinishedLabel.AutoSize := True;

  Left := WizardForm.FinishedLabel.Left;
  Width := WizardForm.FinishedLabel.Width;
  Gap := ScaleX(8);
  BtnW := (Width - Gap) div 2;
  if BtnW > ScaleX(185) then BtnW := ScaleX(185);
  BtnH := ScaleY(28);
  TopY := WizardForm.FinishedLabel.Top + WizardForm.FinishedLabel.Height + ScaleY(10);

  BtnCopyPrompt := AddCopyButton(Left, TopY, BtnW, BtnH, 0, CustomMessage('CopyPromptBtn'));
  BtnCopyJson := AddCopyButton(Left + BtnW + Gap, TopY, BtnW, BtnH, 1, CustomMessage('CopyJsonBtn'));

  TopY := TopY + BtnH + ScaleY(8);
  CopyHintLabel := TNewStaticText.Create(WizardForm);
  CopyHintLabel.Parent := WizardForm.FinishedPage;
  CopyHintLabel.Font.Name := UIFontName;
  CopyHintLabel.Left := Left;
  CopyHintLabel.Top := TopY;
  CopyHintLabel.Width := Width;
  CopyHintLabel.WordWrap := True;
  CopyHintLabel.AutoSize := True;
  CopyHintLabel.Caption := CustomMessage('JsonScopeHint');

  TopY := CopyHintLabel.Top + CopyHintLabel.Height + ScaleY(6);
  MemoH := WizardForm.FinishedPage.ClientHeight - TopY - ScaleY(6);
  if MemoH < ScaleY(56) then MemoH := ScaleY(56);

  OutputMemo := TMemo.Create(WizardForm);
  OutputMemo.Parent := WizardForm.FinishedPage;
  OutputMemo.ParentFont := False;
  OutputMemo.Font.Assign(WizardForm.Font);
  OutputMemo.Font.Name := UIFontName;
  OutputMemo.SetBounds(Left, TopY, Width, MemoH);
  OutputMemo.ReadOnly := True;
  OutputMemo.HideSelection := False;
  OutputMemo.ScrollBars := ssVertical;

  VerifyMemo := TMemo.Create(WizardForm);
  VerifyMemo.Parent := WizardForm.FinishedPage;
  VerifyMemo.Visible := False;
  VerifyMemo.SetBounds(-200, -200, 10, 10);
end;

function InitializeUninstall: Boolean;
var Bin, Script, Msg: String;
begin
  Bin := ExpandConstant('{tmp}\ae-node.exe');
  Script := ExpandConstant('{tmp}\maintain.cjs');
  Result := FileCopy(ExpandConstant('{app}\runtime\node.exe'), Bin, True) and
    FileCopy(ExpandConstant('{app}\scripts\installer\maintain.cjs'), Script, True);
  if Result then Result := (CompareText(GetSHA256OfFile(Bin), '{#NodeHash}') = 0) and
    (CompareText(GetSHA256OfFile(Script), '{#HelperHash}') = 0);
  if Result then Result := CallHelper('preflight', '', Msg)
  else Msg := CustomMessage('RepairBeforeUninstall');
  if not Result then SuppressibleMsgBox(Msg, mbError, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Msg: String;
begin
  if CurUninstallStep = usUninstall then
    if not CallHelper('remove', '', Msg) then begin
      SuppressibleMsgBox(Msg, mbError, MB_OK, IDOK);
      Abort;
    end else if not IsNormalRemoveMsg(Msg) then
      SuppressibleMsgBox(Msg, mbInformation, MB_OK, IDOK);
end;
