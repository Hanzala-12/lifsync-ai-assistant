import { useEffect, useState } from 'react';
import { Mail as MailIcon, Inbox, Send, Edit, Trash2, Search, Star, Clock, FileText, CheckCircle2, ChevronLeft, ChevronRight, RefreshCw, MoreVertical, ShieldCheck, MailWarning } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/hooks/useAuth';
import { getGmailStatus, getGmailAuthUrl, syncGmail, listDocuments, DocumentItem } from '@/lib/services';
import { format, isToday, isYesterday } from 'date-fns';

export function Mail() {
  const { user } = useAuth();
  const [selectedFolder, setSelectedFolder] = useState('inbox');
  const [selectedEmail, setSelectedEmail] = useState<DocumentItem | null>(null);
  
  const [isGmailConnected, setIsGmailConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [emails, setEmails] = useState<DocumentItem[]>([]);
  const [page, setPage] = useState(1);

  const folders = [
    { id: 'inbox', label: 'Inbox', icon: Inbox, count: emails.length },
    { id: 'starred', label: 'Starred', icon: Star },
    { id: 'snoozed', label: 'Snoozed', icon: Clock },
    { id: 'sent', label: 'Sent', icon: Send },
    { id: 'drafts', label: 'Drafts', icon: FileText },
    { id: 'trash', label: 'Trash', icon: Trash2 },
  ];

  useEffect(() => {
    loadGmailData();
  }, [page]);

  async function loadGmailData() {
    try {
      setIsLoading(true);
      const status = await getGmailStatus();
      setIsGmailConnected(status.connected);

      if (status.connected) {
        // Fetch documents where source corresponds to emails
        const response = await listDocuments(page, 50);
        const mailDocs = response.items.filter(
          (doc) => doc.source === "gmail" || doc.source === "outlook"
        );
        setEmails(mailDocs);
        if (mailDocs.length > 0 && !selectedEmail) {
          setSelectedEmail(mailDocs[0]);
        }
      }
    } catch (error) {
      console.error("Failed to load mail data", error);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleConnectGmail() {
    try {
      const response = await getGmailAuthUrl();
      window.location.href = response.url;
    } catch (error) {
      toast.error('Failed to start Gmail setup');
    }
  }

  async function handleSync() {
    try {
      setIsSyncing(true);
      const response = await syncGmail();
      toast.success(`Synced ${response.emails_processed} new email(s).`);
      await loadGmailData();
    } catch (error) {
      toast.error('Sync failed or requires re-authentication.');
    } finally {
      setIsSyncing(false);
    }
  }

  const formatEmailDate = (dateString: string) => {
    const date = new Date(dateString);
    if (isToday(date)) return format(date, 'h:mm a');
    if (isYesterday(date)) return 'Yesterday';
    return format(date, 'MMM d');
  };

  const getSenderName = (doc: DocumentItem) => {
    if (doc.original_filename && doc.original_filename.includes('@')) {
      return doc.original_filename.split(' ')[0]; // Quick extract if email is in filename
    }
    return doc.source === 'gmail' ? 'Gmail Contact' : 'Outlook Contact';
  };

  const getSenderInitials = (name: string) => {
    return name.substring(0, 2).toUpperCase();
  };

  if (isLoading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] border-t bg-background items-center justify-center border-none">
        <div className="flex flex-col items-center gap-4 text-muted-foreground animate-pulse">
          <MailIcon className="w-12 h-12" />
          <p>Loading mailbox...</p>
        </div>
      </div>
    );
  }

  if (!isGmailConnected) {
    return (
      <div className="flex h-[calc(100vh-4rem)] border-t border-none bg-background overflow-hidden relative">
        <div className="w-64 border-r bg-muted/20 p-4 hidden md:flex flex-col">
          <div className="space-y-1 opacity-50 pointer-events-none">
            {folders.map(folder => (
              <div key={folder.id} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-muted-foreground">
                <folder.icon className="w-4 h-4" />
                {folder.label}
              </div>
            ))}
          </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-secondary/5">
          <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mb-6">
            <MailWarning className="w-10 h-10 text-primary" />
          </div>
          <h2 className="text-3xl font-semibold tracking-tight mb-3">Connect your Inbox</h2>
          <p className="text-muted-foreground max-w-md mb-8 text-lg">
            Give LifSync secure access to read your emails so it can automatically extract receipts, bills, and action items effortlessly.
          </p>
          <div className="flex gap-4">
            <Button size="lg" onClick={handleConnectGmail} className="gap-2 text-base h-12 px-8">
              <MailIcon className="w-5 h-5" />
              Connect Google Workspace
            </Button>
          </div>
          <div className="mt-12 text-sm text-muted-foreground flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" />
            We only process emails relevant to life admin. Your data stays private.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] border-t bg-background overflow-hidden relative border-none">
      {/* Sidebar Layout */}
      <div className="w-64 border-r bg-muted/10 p-4 hidden md:flex flex-col">
        <Button className="w-[140px] shadow-sm flex items-center justify-start gap-3 bg-secondary text-secondary-foreground hover:bg-secondary/80 py-6 px-4 rounded-2xl font-medium mb-6">
          <Edit className="w-4 h-4" />
          Compose
        </Button>
        <div className="space-y-0.5">
          {folders.map(folder => (
            <button
              key={folder.id}
              onClick={() => setSelectedFolder(folder.id)}
              className={`w-full flex items-center justify-between px-4 py-2.5 rounded-r-full -ml-4 text-sm transition-colors ${
                selectedFolder === folder.id 
                  ? 'bg-primary/10 text-primary font-medium' 
                  : 'text-foreground/80 hover:bg-secondary/50 font-medium'
              }`}
            >
              <div className="flex items-center gap-4">
                <folder.icon className={`w-[18px] h-[18px] ${selectedFolder === folder.id ? 'text-primary' : 'text-muted-foreground'}`} />
                {folder.label}
              </div>
              {folder.count !== undefined && folder.count > 0 && (
                <span className="text-xs font-semibold px-2 py-0.5 bg-primary/10 text-primary rounded-full">
                  {folder.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Message List Panel */}
      <div className="w-full md:w-[350px] border-r flex flex-col bg-background z-10">
        <div className="p-3 border-b flex items-center gap-2 sticky top-0 bg-background/95 backdrop-blur z-20">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search mail"
              className="w-full bg-secondary/40 rounded-lg pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary focus:bg-background border border-transparent transition-all placeholder:text-muted-foreground/70"
            />
          </div>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={handleSync} disabled={isSyncing}>
                  <RefreshCw className={`w-4 h-4 text-muted-foreground ${isSyncing ? 'animate-spin' : ''}`} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sync Emails</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        
        <div className="flex-1 overflow-y-auto">
          {emails.length === 0 ? (
             <div className="p-8 text-center text-muted-foreground text-sm">
                No emails found. Click sync to fetch recent messages.
             </div>
          ) : (
            emails.map(email => (
              <button
                key={email.id}
                onClick={() => setSelectedEmail(email)}
                className={`w-full text-left p-4 border-b flex items-start gap-3 transition-colors ${
                  selectedEmail?.id === email.id ? 'bg-primary/5 border-l-4 border-l-primary pt-4 pb-4 pl-3' : 'hover:bg-secondary/40 border-l-4 border-l-transparent'
                }`}
              >
                <div className="mt-1">
                   <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-medium text-secondary-foreground">
                      {getSenderInitials(getSenderName(email))}
                   </div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-baseline mb-0.5">
                    <span className="text-[13px] font-semibold text-foreground truncate pr-2">
                      {getSenderName(email)}
                    </span>
                    <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">
                      {formatEmailDate(email.created_at)}
                    </span>
                  </div>
                  <div className="text-[13px] font-medium text-foreground truncate mb-0.5">
                    {email.title}
                  </div>
                  <div className="text-[12px] text-muted-foreground line-clamp-1">
                    {email.raw_text.substring(0, 100) || 'No content preview available...'}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Detail / Reader Panel */}
      <div className="hidden md:flex flex-1 flex-col bg-background">
        {selectedEmail ? (
          <>
            <div className="h-14 border-b flex items-center justify-between px-4 sticky top-0 bg-background z-10">
              <div className="flex gap-1 items-center">
                 <TooltipProvider>
                   <Tooltip>
                     <TooltipTrigger asChild>
                       <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                         <Inbox className="w-[18px] h-[18px]" />
                       </Button>
                     </TooltipTrigger>
                     <TooltipContent>Archive</TooltipContent>
                   </Tooltip>
                 </TooltipProvider>
                 <TooltipProvider>
                   <Tooltip>
                     <TooltipTrigger asChild>
                       <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                         <Trash2 className="w-[18px] h-[18px]" />
                       </Button>
                     </TooltipTrigger>
                     <TooltipContent>Delete</TooltipContent>
                   </Tooltip>
                 </TooltipProvider>
                 <div className="w-[1px] h-4 bg-border mx-1" />
                 <TooltipProvider>
                   <Tooltip>
                     <TooltipTrigger asChild>
                       <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                         <Clock className="w-[18px] h-[18px]" />
                       </Button>
                     </TooltipTrigger>
                     <TooltipContent>Snooze</TooltipContent>
                   </Tooltip>
                 </TooltipProvider>
              </div>
              <div className="flex gap-2 items-center text-muted-foreground">
                 <span className="text-xs font-medium mr-2">1 of {emails.length}</span>
                 <Button variant="ghost" size="icon" className="h-8 w-8"><ChevronLeft className="w-4 h-4" /></Button>
                 <Button variant="ghost" size="icon" className="h-8 w-8"><ChevronRight className="w-4 h-4" /></Button>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 md:p-8">
              <div className="flex justify-between items-start mb-6">
                <h2 className="text-2xl font-normal tracking-tight text-foreground pr-4 leading-tight">{selectedEmail.title}</h2>
              </div>
              
              <div className="flex items-start gap-4 mb-8">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center font-semibold text-primary shrink-0 mt-0.5">
                  {getSenderInitials(getSenderName(selectedEmail))}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-[15px] font-semibold text-foreground flex items-center gap-2">
                         {getSenderName(selectedEmail)}
                         <span className="text-xs font-normal text-muted-foreground">&lt;{selectedEmail.original_filename || 'unknown@example.com'}&gt;</span>
                      </div>
                      <div className="text-[13px] text-muted-foreground mt-0.5">
                        to me
                      </div>
                    </div>
                    <div className="text-[12px] text-muted-foreground flex items-center gap-3">
                       {format(new Date(selectedEmail.created_at), "MMM d, yyyy, h:mm a")}
                       <Button variant="ghost" size="icon" className="h-6 w-6"><Star className="w-4 h-4" /></Button>
                       <Button variant="ghost" size="icon" className="h-6 w-6"><MoreVertical className="w-4 h-4" /></Button>
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="text-[14px] text-foreground/90 whitespace-pre-wrap leading-relaxed max-w-4xl font-sans">
                {selectedEmail.raw_text}
              </div>
              
              <div className="mt-12 flex items-center gap-3 border-t pt-6">
                <Button variant="outline" className="rounded-full px-6 h-10 gap-2 border-muted-foreground/30 text-foreground/80 font-medium">
                  <span className="w-4 h-4 flex items-center justify-center">↩</span>
                  Reply
                </Button>
                <Button variant="outline" className="rounded-full px-6 h-10 gap-2 border-muted-foreground/30 text-foreground/80 font-medium">
                  <span className="w-4 h-4 flex items-center justify-center font-bold">→</span>
                  Forward
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-muted-foreground flex-col gap-4 bg-secondary/10">
            <MailIcon className="w-16 h-16 opacity-10" />
            <p className="text-sm font-medium">Select an item to read</p>
          </div>
        )}
      </div>
    </div>
  );
}
