; AE MCP Studio - Simplified Chinese messages for Inno Setup 6
; Overlay on compiler:Default.isl. Uses Microsoft YaHei UI so CJK glyphs
; render natively under Win32 GDI without relying on Segoe UI FontLink in Windows Sandbox.

[LangOptions]
LanguageName=<7B80><4F53><4E2D><6587>
LanguageID=$0804
LanguageCodePage=936
DialogFontName=Microsoft YaHei UI
DialogFontSize=9
WelcomeFontName=Microsoft YaHei UI
WelcomeFontSize=14

[Messages]
SetupAppTitle=安装 - AE MCP Studio
SetupWindowTitle=AE MCP Studio %1
UninstallAppTitle=卸载 - AE MCP Studio
UninstallAppFullTitle=卸载 %1
InformationTitle=提示
ConfirmTitle=确认
ErrorTitle=错误

SetupLdrStartupMessage=即将安装 %1，是否继续？
SetupAlreadyRunning=安装程序已在运行中。
ExitSetupTitle=退出安装
ExitSetupMessage=安装尚未完成。如果现在退出，程序将不会完成安装。%n%n你可以稍后重新运行安装程序。%n%n确定要退出吗？

SelectLanguageTitle=选择安装语言 / Select Language
SelectLanguageLabel=请选择安装期间使用的界面语言：

ButtonBack=< 上一步(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安装或修复(&I)
ButtonOK=确定
ButtonCancel=取消
ButtonYes=是(&Y)
ButtonYesToAll=全部是(&A)
ButtonNo=否(&N)
ButtonNoToAll=全部否(&O)
ButtonFinish=完成(&F)
ButtonBrowse=浏览(&R)...
ButtonWizardBrowse=浏览(&R)...
ButtonNewFolder=新建文件夹(&M)

ClickNext=点击「下一步」继续，或点击「取消」退出安装。
BrowseDialogTitle=选择文件夹
BrowseDialogLabel=请在下方列表中选择目标文件夹，然后点击「确定」。
NewFolderName=新建文件夹

WizardSelectDir=选择安装位置
SelectDirDesc=要将 [name] 安装到哪里？
SelectDirLabel3=安装程序会将 [name] 安装到以下独立目录。请勿选择源码仓库、已有程序目录或个人文件目录。
SelectDirBrowseLabel=点击「下一步」继续。如需更改位置，请点击「浏览」选择一个新的空目录。
DiskSpaceGBLabel=至少需要 [gb] GB 可用磁盘空间。
DiskSpaceMBLabel=至少需要 [mb] MB 可用磁盘空间。
CannotInstallToNetworkDrive=不支持安装到网络驱动器。
CannotInstallToUNCPath=不支持安装到 UNC 网络路径。
InvalidPath=请输入包含盘符的完整本地路径，例如：%n%nC:\Programs\AE MCP Studio
InvalidDrive=所选驱动器不存在或无法访问，请重新选择。
DiskSpaceWarningTitle=磁盘空间不足
DiskSpaceWarning=安装至少需要 %1 KB 可用空间，但所选驱动器仅剩 %2 KB。%n%n仍要继续吗？
DirNameTooLong=文件夹名称或路径过长。
InvalidDirName=文件夹名称无效。
BadDirName32=文件夹名称不能包含以下字符：%n%n%1
DirExistsTitle=文件夹已存在
DirExists=文件夹：%n%n%1%n%n已经存在。仍要使用该文件夹吗？
DirDoesntExistTitle=文件夹不存在
DirDoesntExist=文件夹：%n%n%1%n%n不存在。是否创建该文件夹？

WizardSelectTasks=附加选项
SelectTasksDesc=是否需要从原有源码安装切换链接？
SelectTasksLabel2=仅在当前电脑已有源码部署的 AE MCP Studio 面板或技能链接、且希望切换到本独立版时勾选。原链接将在卸载时自动还原。

WizardReady=准备就绪
ReadyLabel1=已准备好在当前电脑上安装或维护 [name]。
ReadyLabel2a=点击「安装或修复」开始执行；如需核对或修改选项，请点击「上一步」。
ReadyLabel2b=点击「安装或修复」开始执行。
ReadyMemoDir=安装位置：
ReadyMemoTasks=附加选项：

WizardPreparing=正在准备
PreparingDesc=正在核对运行环境与现有设置…
CannotContinue=无法继续执行，请点击「取消」退出后按提示处理。

WizardInstalling=正在安装
InstallingLabel=正在配置 [name]，请稍候…
ExtractingLabel=正在释放运行环境文件…

FinishedHeadingLabel=AE MCP Studio 安装完成
FinishedLabelNoIcons=已完成 [name] 的安装配置。
FinishedLabel=已完成 [name] 的安装配置。
ClickFinish=点击「完成」关闭安装向导。

ConfirmUninstall=确定要卸载 %1 吗？%n%n卸载将撤回本安装写入的程序文件、面板与技能链接及由本工具修改的 CEP 调试设置，个人片段与素材设置将保留。
UninstallStatusLabel=正在移除 %1 并还原原有设置，请稍候…
UninstalledAll=已成功卸载 %1。个人片段与素材设置已保留在用户目录中。
UninstalledMost=%1 卸载已完成。%n%n个别被占用的临时文件未能立即清理，退出相关程序后可手动删除。
WizardUninstalling=正在卸载
StatusUninstalling=正在卸载 %1…
