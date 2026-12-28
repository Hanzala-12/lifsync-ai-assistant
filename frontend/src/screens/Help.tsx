import { PRIVACY } from "../ui/privacy";
import { Group, Screen } from "../ui/kit";

const help: Array<[string, string]> = [
  ["How do I add an electricity bill?", "Press the + button, then Bill reference number. Type the 14 digits printed on your bill."],
  ["How do I pay a bill?", "Open the bill and press Pay. Your number is copied and your payment app opens. Pay there, then press Mark as paid here."],
  ["How does the 200-unit check work?", "Type the meter reading from your last bill. Then type what the meter shows now, every few days. The app warns you before you pass 200 units."],
  ["How do I get medicine reminders?", "Add the medicine and choose Morning, Afternoon or Night. The phone reminds you at that time."],
  ["What is the AI key?", "It is a free password from Google that lets the app read photos of papers for you. The app works without it."],
  ["What happens if I forget my PIN?", "Nobody can open the vault without your PIN or fingerprint. You would have to erase it."],
  ["How do I keep my data safe?", "Settings, then Save backup. Send that file to your own WhatsApp or Google Drive."],
  ["Is my data sent anywhere?", PRIVACY],
];

export function Help() {
  return (
    <Screen title="Help" back>
      <Group>
        {help.map(([question, answer]) => (
          <details key={question} className="px-4 py-2">
            <summary className="flex min-h-12 cursor-pointer items-center font-bold">{question}</summary>
            <p className="pb-3 leading-relaxed text-dim">{answer}</p>
          </details>
        ))}
      </Group>
    </Screen>
  );
}
