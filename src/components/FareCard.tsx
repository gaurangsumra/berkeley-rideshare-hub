import { CheckCircle2, CircleDashed } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { money, type Rider } from "@/lib/rides";

interface FareCardProps {
  fare: { amount: number; payerId: string; share: number; owing: string[] };
  riders: Rider[];
  userId: string;
}

/** What a shared ride cost, and who still has to pay their part. */
export const FareCard = ({ fare, riders, userId }: FareCardProps) => {
  const name = (id: string) => (id === userId ? "You" : riders.find((r) => r.id === id)?.name ?? "Someone");
  const others = riders.filter((r) => r.id !== fare.payerId && r.status === "joined");

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <p>
          <span className="font-semibold">
            {name(fare.payerId)} paid {money(fare.amount)}.
          </span>{" "}
          <span className="text-muted-foreground">Each share is {money(fare.share)}.</span>
        </p>
        <ul className="space-y-1 text-sm">
          {others.map((rider) => {
            const owes = fare.owing.includes(rider.id);
            const Icon = owes ? CircleDashed : CheckCircle2;
            return (
              <li key={rider.id} className="flex items-center gap-2">
                <Icon className={`h-4 w-4 ${owes ? "text-muted-foreground" : "text-primary"}`} aria-hidden="true" />
                {name(rider.id)}
                <span className="text-muted-foreground">{owes ? "still to pay" : "settled"}</span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
};
