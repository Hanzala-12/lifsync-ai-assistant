import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "../ui/icons";
import { listNotifications, markNotificationRead, markNotificationsReadAll, AppNotification } from "@/lib/services";
import { run, shortDate, useData } from "../ui/data";
import { Empty, Group, IconButton, Loading, Row, Screen } from "../ui/kit";

const target = (type: AppNotification["type"]) => (type.startsWith("utility") || type === "budget_alert" ? "/bills" : type === "medication_refill" ? "/medicines" : "/tasks");

export function Alerts() {
  const navigate = useNavigate();
  const { data } = useData(() => listNotifications(1, 50));
  return (
    <Screen title="Notifications" back action={data?.unread_count ? <IconButton icon={CheckCheck} label="Mark all as read" onClick={() => void run(markNotificationsReadAll)} /> : null}>
      {!data ? (
        <Loading />
      ) : !data.items.length ? (
        <Empty icon={Bell} title="No notifications" hint="Reminders and new bills show up here." />
      ) : (
        <Group>
          {data.items.map((n) => (
            <Row key={n.id} icon={Bell} tone={n.read_at ? "plain" : "brand"} title={n.title} detail={<span className="block">{n.body}</span>} note={shortDate(n.created_at)} onClick={() => { if (!n.read_at) void run(() => markNotificationRead(n.id)); navigate(target(n.type)); }} />
          ))}
        </Group>
      )}
    </Screen>
  );
}
