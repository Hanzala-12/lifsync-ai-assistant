import { useNavigate } from "react-router-dom";
import { ChartColumn, FileText, Fuel, MessageCircle, Pill, Search, Settings } from "lucide-react";
import { Group, Row, Screen } from "../ui/kit";

export function More() {
  const navigate = useNavigate();
  return (
    <Screen title="More">
      <Group>
        <Row icon={FileText} title="My files" detail="Documents and vault" chevron onClick={() => navigate("/files")} />
        <Row icon={Fuel} title="Vehicles and fuel" chevron onClick={() => navigate("/vehicles")} />
        <Row icon={Pill} title="Medicines" chevron onClick={() => navigate("/medicines")} />
      </Group>
      <Group>
        <Row icon={MessageCircle} title="Ask LifeSync" detail="Chat about what is due" chevron onClick={() => navigate("/chat")} />
        <Row icon={ChartColumn} title="Spending" detail="Month by month" chevron onClick={() => navigate("/spending")} />
        <Row icon={Search} title="Search" chevron onClick={() => navigate("/search")} />
      </Group>
      <Group>
        <Row icon={Settings} title="Settings" detail="AI key and backup" chevron onClick={() => navigate("/settings")} />
      </Group>
    </Screen>
  );
}
