import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Search as SearchIcon, FileText, Package, Zap, BellRing } from "lucide-react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/src/components/ui/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ApiError } from "@/lib/api";
import { formatDatePK, formatDateTimePK } from "@/lib/format";
import { globalSearch, SearchResult } from "@/lib/services";

export function Search() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryFromUrl = searchParams.get("q") || "";

  const [queryInput, setQueryInput] = useState(queryFromUrl);
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<SearchResult | null>(null);

  useEffect(() => {
    setQueryInput(queryFromUrl);
  }, [queryFromUrl]);

  useEffect(() => {
    let cancelled = false;

    async function runSearch() {
      if (queryFromUrl.trim().length < 2) {
        setResults(null);
        return;
      }
      try {
        setIsLoading(true);
        const payload = await globalSearch(queryFromUrl.trim(), 12);
        if (!cancelled) {
          setResults(payload);
        }
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof ApiError ? error.message : "Search failed";
          toast.error(message);
          setResults(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    runSearch();
    return () => {
      cancelled = true;
    };
  }, [queryFromUrl]);

  const totals = useMemo(() => {
    if (!results) {
      return 0;
    }
    return (
      results.documents.length +
      results.items.length +
      results.reminders.length +
      results.utility_accounts.length
    );
  }, [results]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = queryInput.trim();
    if (trimmed.length < 2) {
      toast.error("Type at least 2 characters.");
      return;
    }
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="text-center space-y-4 py-8">
        <h1 className="text-4xl font-bold tracking-tight">Global Search</h1>
        <p className="text-muted-foreground text-lg">Find anything across your documents, items, and accounts.</p>
        
        <form className="relative max-w-2xl mx-auto mt-8" onSubmit={handleSubmit}>
          <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <Input 
            placeholder="Search for 'Tax Return' or 'Insurance'..." 
            className="pl-12 h-14 text-lg rounded-full bg-secondary/50 border-border/50 focus-visible:ring-primary shadow-sm"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
          />
          <Button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-6" type="submit">
            Search
          </Button>
        </form>
      </div>

      <div className="space-y-4 pt-8">
        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Search Results</h3>

        {queryFromUrl.trim().length < 2 ? (
          <Card className="border-border/50 shadow-sm">
            <CardContent className="p-6 text-sm text-muted-foreground">Type at least 2 characters to search.</CardContent>
          </Card>
        ) : isLoading ? (
          <Card className="border-border/50 shadow-sm">
            <CardContent className="p-6 text-sm text-muted-foreground">Searching...</CardContent>
          </Card>
        ) : !results || totals === 0 ? (
          <Card className="border-border/50 shadow-sm">
            <CardContent className="p-0"><EmptyState icon={<SearchIcon />} title={`No results for '${queryFromUrl}'`} description="Try searching by document title, provider name, or item type." compact /></CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {results.documents.map((doc) => (
              <Link key={`doc-${doc.id}`} to={`/documents/${doc.id}`}>
                <Card className="border-border/50 shadow-sm hover:shadow-md transition-all cursor-pointer group">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-semibold truncate">{doc.title}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{doc.snippet || "No preview available"}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <Badge variant="outline" className="hidden sm:inline-flex uppercase">Document</Badge>
                      <span className="text-xs text-muted-foreground">{formatDatePK(doc.created_at)}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}

            {results.items.map((item) => (
              <Link key={`item-${item.id}`} to={`/items?highlight=${item.id}`}>
                <Card className="border-border/50 shadow-sm hover:shadow-md transition-all cursor-pointer group">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform shrink-0">
                        <Package className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-semibold truncate">{item.title}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{item.item_type.toUpperCase()} â€¢ {item.entity_name || "Unknown entity"}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <Badge variant="outline" className="hidden sm:inline-flex uppercase">Item</Badge>
                      <span className="text-xs text-muted-foreground uppercase">{item.final_urgency}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}

            {results.reminders.map((reminder) => (
              <Link key={`reminder-${reminder.id}`} to={`/items?highlight=${reminder.extracted_item_id}`}>
                <Card className="border-border/50 shadow-sm hover:shadow-md transition-all cursor-pointer group">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform shrink-0">
                        <BellRing className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-semibold truncate">{reminder.item_title || "Reminder"}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{formatDateTimePK(reminder.snoozed_until || reminder.remind_at)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <Badge variant="outline" className="hidden sm:inline-flex uppercase">Reminder</Badge>
                      <span className="text-xs text-muted-foreground uppercase">{reminder.channel}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}

            {results.utility_accounts.map((account) => (
              <Link key={`utility-${account.id}`} to="/utility">
                <Card className="border-border/50 shadow-sm hover:shadow-md transition-all cursor-pointer group">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform shrink-0">
                        <Zap className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-semibold truncate">{account.nickname || account.provider_name}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{account.provider_id} â€¢ {account.reference_number}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <Badge variant="outline" className="hidden sm:inline-flex uppercase">Utility</Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

