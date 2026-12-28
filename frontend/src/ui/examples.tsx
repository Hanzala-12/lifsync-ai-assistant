/** Made-up entries for empty screens. They are never saved and always sit under the word "Example". */
import { Car, Bell, FileText, Fuel, Heartbeat, Image, Lock, Pill, ReceiptText } from "./icons";
import { Group, Row } from "./kit";
import { Paper } from "./paper";

const Rows = ({ children }: { children: React.ReactNode }) => <div className="-mt-7"><Group>{children}</Group></div>;

export const BillExample = () => <Paper company="IESCO" name="Home meter" month="January" amount="Rs 4,200" lines={[["Units", "143"], ["Due date", "14 Jan"]]} status="Due in 3 days" tone="warn" />;
export const TasksExample = () => <Rows><Row icon={ReceiptText} title="School fee" detail="Rs 4,500" note="Due tomorrow" /><Row icon={Heartbeat} title="Doctor's appointment" note="Due in 6 days" /></Rows>;
export const DoneExample = () => <Rows><Row icon={ReceiptText} title="School fee" note="Done" /></Rows>;
export const CheckExample = () => <Rows><Row icon={ReceiptText} title="Water bill" detail="Is this Rs 650 or Rs 850?" /></Rows>;
export const MedicinesExample = () => <Rows><Row icon={Pill} title="Blood pressure tablet" detail="Ammi, 8:00 am" note="Buy in 6 days" /><Row icon={Pill} title="Vitamin D" detail="Abbu, 9:00 pm" note="Buy in 20 days" /></Rows>;
export const VehiclesExample = () => <Rows><Row icon={Car} title="Suzuki Alto" value="Rs 6,300" note="This month" /><Row icon={Fuel} title="12 litres" value="Rs 3,180" note="4 Jan" /></Rows>;
export const FilesExample = () => <Rows><Row icon={FileText} title="Fridge warranty" detail="Ends in March" note="4 Jan" /><Row icon={Image} title="School letter" note="2 Jan" /></Rows>;
export const VaultExample = () => <Rows><Row icon={Lock} title="CNIC copy" detail="Private file" /><Row icon={Lock} title="Degree" detail="Private file" /></Rows>;
export const SpendingExample = () => <Rows><Row icon={ReceiptText} title="Bills" value="Rs 7,400" /><Row icon={Fuel} title="Fuel" value="Rs 6,300" /><Row icon={Pill} title="Medicines" value="Rs 1,200" /></Rows>;
export const AlertsExample = () => <Rows><Row icon={Bell} title="Bill due soon" detail="IESCO, Rs 4,200, due in 2 days" note="Today" /></Rows>;
export const SearchExample = () => <Rows><Row icon={ReceiptText} title="bijli" detail="Finds your electricity bills" /><Row icon={Pill} title="Panadol" detail="Finds the medicine" /></Rows>;
