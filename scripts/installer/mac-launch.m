#import <Foundation/Foundation.h>
#include <unistd.h>
#include <stdlib.h>
#include <string.h>

int main(int argc, char **argv) {
    @autoreleasepool {
        NSString *root = [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"studio"];
        const char *node = [[root stringByAppendingPathComponent:@"runtime/node"] fileSystemRepresentation];
        const char *manager = [[root stringByAppendingPathComponent:@"scripts/installer/mac-maintain.cjs"] fileSystemRepresentation];
        unsetenv("NODE_PATH");
        unsetenv("NODE_OPTIONS");
        unsetenv("NODE_V8_COVERAGE");
        unsetenv("NODE_COMPILE_CACHE");
        setenv("PATH", "/usr/bin:/bin:/usr/sbin:/sbin", 1);
        if (argc == 2 && strcmp(argv[1], "--verify") == 0) {
            const char *check = [[root stringByAppendingPathComponent:@"scripts/verify-mac-runtime.mjs"] fileSystemRepresentation];
            execl(node, node, "--no-global-search-paths", check, "--json", (char *)NULL);
            return 1;
        }
        execl(node, node, "--no-global-search-paths", manager, (char *)NULL);
        execl("/usr/bin/osascript", "osascript", "-e", "display dialog \"Reopen the installer to repair AE MCP Studio. 请重新打开安装包修复。\" buttons {\"OK\"}", (char *)NULL);
        return 1;
    }
}
