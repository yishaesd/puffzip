// Per-user, offline installer. No admin rights, scripts, network or registry needed.
typedef __WCHAR_TYPE__ W;
typedef const W *Text;
typedef unsigned int U;
typedef void *Handle;
typedef struct { U a; unsigned short b,c; unsigned char d[8]; } Guid;
typedef struct Interface { void **vt; } Interface;
typedef int (*Method)(Interface*,...);
#define call(p,n,...) ((Method)((p)->vt[n]))((p), ##__VA_ARGS__)
extern int MessageBoxW(Handle,Text,Text,U);
extern int SHGetFolderPathW(Handle,int,Handle,U,W*);
extern int CoInitializeEx(Handle,U);
extern void CoUninitialize(void);
extern int CoCreateInstance(const Guid*,Handle,U,const Guid*,Interface**);
extern int CreateDirectoryW(Text,Handle);
extern U GetFileAttributesW(Text);
extern Handle CreateFileW(Text,U,U,Handle,U,U,Handle);
extern int WriteFile(Handle,const void*,U,U*,Handle);
extern int CloseHandle(Handle);
extern int DeleteFileW(Text);
extern int RemoveDirectoryW(Text);
extern long long ShellExecuteW(Handle,Text,Text,Text,Text,int);
extern void ExitProcess(U);
#include "payload.h"
static const Guid shell={0x00021401,0,0,{0xc0,0,0,0,0,0,0,0x46}};
static const Guid linkID={0x000214f9,0,0,{0xc0,0,0,0,0,0,0,0x46}};
static const Guid persistID={0x0000010b,0,0,{0xc0,0,0,0,0,0,0,0x46}};
static W folder[300],html[300],ico[300],desktop[300],menu[300];
static const W title[]=L"PuffZip · 反向压缩机 1.0";
static int path(W *out, int csidl, Text tail){
    if(SHGetFolderPathW(0,csidl|0x8000,0,0,out)!=0)return 0;
    U n=0;
    while(out[n])n++;
    while(*tail && n<259)out[n++]=*tail++;
    out[n]=0;
    return !*tail;
}
static int exists(Text name){return GetFileAttributesW(name)!=0xffffffff;}
static int put(Text name,const unsigned char *bytes,U size){
    Handle h=CreateFileW(name,0x40000000,0,0,2,128,0);
    if(h==(Handle)-1)return 0;
    U n=0;
    int ok=WriteFile(h,bytes,size,&n,0);
    return CloseHandle(h) && ok && n==size;
}
static int shortcut(Text target){
    Interface *link=0, *persist=0;
    if(CoCreateInstance(&shell,0,1,&linkID,&link)<0)return 0;
    int ok=call(link,20,html)>=0 && call(link,9,folder)>=0 &&
           call(link,17,ico,0)>=0 && call(link,7,title)>=0 &&
           call(link,0,&persistID,&persist)>=0;
    if(ok){
        ok=call(persist,6,target,1)>=0;
        call(persist,2);
    }
    call(link,2);
    return ok;
}
static int fail(Text text){
    MessageBoxW(0,text,title,16);
    return 1;
}
static int run(void){
    if(!path(folder,28,L"\\PuffZip") || !path(html,28,L"\\PuffZip\\PuffZip.html") ||
       !path(ico,28,L"\\PuffZip\\PuffZip.ico") ||
       !path(desktop,16,L"\\PuffZip.lnk") || !path(menu,2,L"\\PuffZip.lnk"))
        return fail(L"无法获取当前用户的安装路径，或路径过长。");
    if(exists(html)){
        int choice=MessageBoxW(0,L"已安装 PuffZip。\n\n是   重新安装\n否   卸载\n取消   退出",title,0x243);
        if(choice==2)return 0;
        if(choice==7){
            if(MessageBoxW(0,L"确认删除 PuffZip 和它的两个快捷方式？已下载的 ZIP 将保留。",title,0x124)!=6)return 0;
            DeleteFileW(desktop); DeleteFileW(menu);
            DeleteFileW(ico); DeleteFileW(html); RemoveDirectoryW(folder);
            if(exists(html)||exists(ico)||exists(menu)||exists(desktop))
                return fail(L"部分文件无法移除，请关闭程序后重试。");
            MessageBoxW(0,L"PuffZip 已卸载。",title,64);
            return 0;
        }
        if(choice!=6)return 0;
    } else {
        if(exists(ico)||exists(desktop)||exists(menu))
            return fail(L"发现同名文件或快捷方式。请先核对并移走同名项目。");
        if(MessageBoxW(0,L"将为当前用户安装 PuffZip，创建桌面和开始菜单快捷方式。\n\n安装位置为 %LOCALAPPDATA%\\PuffZip。程序使用默认浏览器，支持离线操作。\n\n再次运行本安装包可卸载。是否继续？",title,0x44)!=6)return 0;
    }
    if(!exists(folder) && !CreateDirectoryW(folder,0))return fail(L"无法创建安装目录。");
    if(!put(html,page,sizeof page)||!put(ico,icon,sizeof icon))return fail(L"写入失败，请检查目录权限和剩余空间。");
    int linked=0;
    if(CoInitializeEx(0,2)>=0){
        int a=shortcut(menu), b=shortcut(desktop);
        linked=a&&b;
        CoUninitialize();
    }
    if(!linked) MessageBoxW(0,L"已安装，但快捷方式未全部创建。可手动打开 %LOCALAPPDATA%\\PuffZip\\PuffZip.html。",title,48);
    if(MessageBoxW(0,L"安装完成。是否立即打开反向压缩机？",title,68)==6){
        if(ShellExecuteW(0,L"open",html,0,folder,1)<=32)
            MessageBoxW(0,L"请用 Edge 或 Chrome 打开桌面上的 PuffZip。",title,48);
    }
    return 0;
}
void start(void){ ExitProcess(run()); }
