import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChartColumn, FileText, Fuel, MessageCircle, Pill, Search, Settings } from "lucide-react";
import { getLatestReport } from "@/lib/services";
import { rupees, useData } from "../ui/data";
import { Group, Row, Screen, Sheet } from "../ui/kit";

export function More() {
  const navigate = useNavigate();
  const report = useData(getLatestReport, "", "report");
  const [open, setOpen] = useState(false);
  const spending = Object.entries(report.data?.report_data.spending_by_type ?? {});
  return (
    <Screen title="More">
      <Group>
        <Row icon={FileText} title="My files" detail="Documents and vault" chevron onClick={() => navigate("/files")} />
        <Row icon={Fuel} title="Vehicles and fuel" chevron onClick={() => navigate("/vehicles")} />
        <Row icon={Pill} title="Medicines" chevron onClick={() => navigate("/medicines")} />
      </Group>
      <Group>
        <Row icon={MessageCircle} title="Ask LifeSync" detail="Chat about what is due" chevron onClick={() => navigate("/chat")} />
        <Row icon={ChartColumn} title="This month" detail={report.data ? rupees(report.data.total_amount) : undefined} chevron onClick={() => setOpen(true)} />
        <Row icon={Search} title="Search" chevron onClick={() => navigate("/search")} />
      </Group>
      <Group>
        <Row icon={Settings} title="Settings" detail="AI key and backup" chevron onClick={() => navigate("/settings")} />
      </Group>
      {open && report.data ? (
        <Sheet title="This month" onClose={() => setOpen(false)}>
          <p className="text-4xl font-bold tabular-nums">{rupees(report.data.total_amount)}</p>
          <p className="pt-1 text-dim">{report.data.ai_summary}</p>
          {spending.length ? <Group>{spending.map(([type, amount]) => <Row key={type} title={type[0].toUpperCase() + type.slice(1)} value={rupees(amount)} />)}</Group> : null}
        </Sheet>
      ) : null}
    </Screen>
  );
}
