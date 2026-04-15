import os
import re

target_dir = r"D:\LIFSYNC\frontend\src\pages"
files = [
    "Dashboard.tsx", "Documents.tsx", "DocumentDetail.tsx", 
    "Items.tsx", "FuelPage.tsx", "Groceries.tsx", 
    "MedicationPage.tsx", "UtilityAccounts.tsx", "Upload.tsx"
]

for f in files:
    filepath = os.path.join(target_dir, f)
    if not os.path.exists(filepath):
        print(f"Skipping {f}")
        continue
    
    with open(filepath, "r", encoding="utf-8") as file:
        content = file.read()

    # Cards: Add border-border/60 and shadow-sm
    content = content.replace("<Card>", '<Card className="border-border/60 shadow-sm">')
    
    def repl_card(m):
        classes = m.group(1)
        if "border-border/60" not in classes:
            classes += " border-border/60"
        if "shadow-sm" not in classes:
            classes += " shadow-sm"
        return f'<Card className="{classes}"'
    content = re.sub(r'<Card\s+className="([^"]+)"', repl_card, content)

    # TableRow: Add hover:bg-muted/50 transition-colors
    content = content.replace("<TableRow>", '<TableRow className="hover:bg-muted/50 transition-colors">')
    
    def repl_tr(m):
        classes = m.group(1)
        if "hover:bg-muted/50" not in classes:
            classes += " hover:bg-muted/50 transition-colors"
        return f'<TableRow className="{classes}"'
    content = re.sub(r'<TableRow\s+className="([^"]+)"', repl_tr, content)

    # Gap adjustments for metric card grids (grid-cols-2 lg:grid-cols-4 gap-4 -> gap-6)
    content = content.replace('gap-4 md:grid-cols-2', 'gap-6 md:grid-cols-2')
    content = content.replace('gap-4 lg:grid-cols-4', 'gap-6 lg:grid-cols-4')
    
    with open(filepath, "w", encoding="utf-8") as file:
        file.write(content)

print("Applied quick card and table updates.")
