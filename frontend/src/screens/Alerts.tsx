import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "../ui/icons";
import { listNotifications, markNotificationRead, markNotificationsReadAll, AppNotification } from "@/lib/services";
import { run, shortDate, useData } from "../ui/data";
import { AlertsExample } from "../ui/examples";
import { Button, Empty, Group, IconButton, Loading, Row, Screen } from "../ui/kit";

const target = (type: AppNotification["type"]) => (type.startsWith("utility") || type === "budget_alert" ? "/bills" : type === "medication_refill" ? "/medicines" : "/tasks");

export function Alerts() {
  const navigate = useNavigate();
  const { data } = useData(() => listNotifications(1, 50));
  return (
    <Screen title="Notifications" back action={data?.unread_count ? <IconButton icon={CheckCheck} label="Mark all as read" onClick={() => void run(markNotificationsReadAll)} /> : null}>
      {!data ? (
        <Loading />
      ) : !data.items.length ? (
        <Empty title="No notifications" hint="Reminders and new bills show up here." example={<AlertsExample />}>
          <Button kind="soft" onClick={() => navigate("/tasks")}>See your tasks</Button>
        </Empty>
      ) : (
        <Group>
          {data.items.map((n) => (
            <Row key={n.id} icon={Bell} title={n.title} detail={<span className="block">{n.body}</span>} note={n.read_at ? shortDate(n.created_at) : "New"} noteTone="brand" onClick={() => { if (!n.read_at) void run(() => markNotificationRead(n.id)); navigate(target(n.type)); }} />
          ))}
        </Group>
      )}
    </Screen>
  );
}
