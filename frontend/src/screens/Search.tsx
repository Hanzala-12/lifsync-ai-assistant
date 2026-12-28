import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FileText, CircleCheckBig, Zap, Pill, Car } from "../ui/icons";
import { globalSearch, SearchResult } from "@/lib/services";
import { dueTone, rupees, when } from "../ui/data";
import { SearchExample } from "../ui/examples";
import { Empty, Group, Row, Screen } from "../ui/kit";

export function Search() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const [result, setResult] = useState<SearchResult>();
  useEffect(() => {
    let stale = false;
    if (query.trim().length < 2) setResult(undefined);
    else void globalSearch(query.trim()).then((r) => !stale && setResult(r));
    return () => { stale = true; };
  }, [query]);
  const nothing = result && !result.items.length && !result.documents.length && !result.utility_accounts.length && !result.medications.length && !result.vehicles.length;

  return (
    <Screen title="Search" back>
      <div className="pt-1"><input autoFocus aria-label="Search" type="search" placeholder="Bills, medicines, cars, files" value={query} onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} className="min-h-12 w-full rounded-control border-0 bg-fill px-4 text-base" /></div>
      {!result ? (
        <Empty title="Search everything" hint="Type at least two letters, in English or Urdu." example={<SearchExample />} />
      ) : nothing ? (
        <Empty title="No results" hint={`Nothing matches "${query}".`} />
      ) : (
        <>
          {result.items.length ? (
            <Group title="Tasks">
              {result.items.map((i) => <Row key={i.id} icon={CircleCheckBig} title={i.title} detail={i.entity_name} value={rupees(i.amount)} note={i.is_resolved ? "Done" : when(i.due_date)} noteTone={i.is_resolved ? "brand" : dueTone(i.due_date)} onClick={() => navigate(`/tasks?tab=${i.is_resolved ? "done" : "open"}`)} />)}
            </Group>
          ) : null}
          {result.documents.length ? (
            <Group title="Files">
              {result.documents.map((d) => <Row key={d.id} icon={FileText} title={d.title} detail={d.snippet} onClick={() => navigate(`/files/${d.id}`)} />)}
            </Group>
          ) : null}
          {result.medications.length ? (
            <Group title="Medicines">
              {result.medications.map((m) => <Row key={m.id} icon={Pill} title={m.name} detail={m.dosage} chevron onClick={() => navigate("/medicines")} />)}
            </Group>
          ) : null}
          {result.vehicles.length ? (
            <Group title="Vehicles">
              {result.vehicles.map((v) => <Row key={v.id} icon={Car} title={v.name} detail={v.license_plate} chevron onClick={() => navigate("/vehicles")} />)}
            </Group>
          ) : null}
          {result.utility_accounts.length ? (
            <Group title="Bills">
              {result.utility_accounts.map((a) => <Row key={a.id} icon={Zap} title={a.nickname || a.provider_name} detail={a.reference_number} onClick={() => navigate(`/bills/${a.id}`)} />)}
            </Group>
          ) : null}
        </>
      )}
    </Screen>
  );
}
