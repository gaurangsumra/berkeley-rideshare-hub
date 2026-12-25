import { useState } from "react";
import { Check, Copy, Link2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isDemoMode } from "@/demo/mode";
import { createInvite } from "@/lib/inviteLink";
import { errorMessage } from "@/lib/utils";

interface InviteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rideId: string;
}

export const InviteDialog = ({ open, onOpenChange, rideId }: InviteDialogProps) => {
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [working, setWorking] = useState(false);
  const [copied, setCopied] = useState(false);
  const demo = isDemoMode();

  const reset = () => {
    setLink(null);
    setNote("");
    setEmail("");
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const address = email.trim();
    setWorking(true);
    try {
      const result = await createInvite(rideId, address || undefined);
      if (result.existingUser) {
        toast.success(`${address} already has an account. The invitation is in their notifications.`);
        reset();
        onOpenChange(false);
        return;
      }
      setLink(result.inviteLink);
      if (demo) setNote("The live site makes a private link here. This one opens the demo.");
      else if (result.emailSent) setNote(`Sent to ${address}. You can also pass the link on yourself.`);
      else if (address) setNote(`The email could not be sent, so pass this link to ${address} yourself. Only that address can use it.`);
      else setNote("Works once, for three days.");
    } catch (error) {
      toast.error(errorMessage(error, "The invite could not be created"));
    } finally {
      setWorking(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(link!);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copying is blocked in this browser. Select the link and copy it by hand.");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite someone</DialogTitle>
          <DialogDescription>They don't need a berkeley.edu address. They will see this ride and nothing else.</DialogDescription>
        </DialogHeader>

        {link ? (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input value={link} readOnly aria-label="Invite link" onFocus={(e) => e.target.select()} />
              <Button size="icon" variant="outline" onClick={handleCopy} aria-label={copied ? "Copied" : "Copy link"}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">{note}</p>
            <div className="flex gap-2">
              {!demo && (
                <Button asChild variant="outline" className="flex-1">
                  <a href={`https://wa.me/?text=${encodeURIComponent(`Join my ride on Berkeley Rides: ${link}`)}`} target="_blank" rel="noopener noreferrer">
                    Share on WhatsApp
                  </a>
                </Button>
              )}
              <Button variant="secondary" className="flex-1" onClick={reset}>
                Make another
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-email">Their email (optional)</Label>
              <Input id="invite-email" type="email" placeholder="friend@example.com" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
              <p className="text-xs text-muted-foreground">With an email, only that person can use the link.</p>
            </div>
            <Button type="submit" disabled={working} className="w-full">
              {email.trim() ? <Mail className="mr-2 h-4 w-4" aria-hidden="true" /> : <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />}
              {working ? "One moment..." : email.trim() ? "Send invite" : "Create a link"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
