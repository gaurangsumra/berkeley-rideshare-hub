import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";
import { Loader2, DollarSign, Users } from "lucide-react";
import { emailRiders, initials, money, tellRiders, type Rider } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";
import { VenmoUsernameDialog } from "./VenmoUsernameDialog";

interface PostRidePaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rideId: string;
  members: Pick<Rider, "id" | "name" | "photo">[];
  currentUserId: string;
  travelMode: string;
  eventName: string;
  onRecorded?: () => void;
}

export const PostRidePaymentDialog = ({
  open,
  onOpenChange,
  rideId,
  members,
  currentUserId,
  travelMode,
  eventName,
  onRecorded,
}: PostRidePaymentDialogProps) => {
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<'venmo-check' | 'enter-amount' | 'show-split'>('venmo-check');
  const [venmoUsername, setVenmoUsername] = useState<string | null>(null);
  const [showVenmoDialog, setShowVenmoDialog] = useState(false);
  const [splitAmount, setSplitAmount] = useState(0);

  useEffect(() => {
    if (open) {
      setAmount("");
      setStep('venmo-check');
      checkVenmoUsername();
    }
  }, [open, currentUserId]);

  const checkVenmoUsername = async () => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('venmo_username')
        .eq('id', currentUserId)
        .single();

      if (error) throw error;

      if (data.venmo_username) {
        setVenmoUsername(data.venmo_username);
        setStep('enter-amount');
      } else {
        setShowVenmoDialog(true);
      }
    } catch (error) {
      toast.error('Failed to load your profile');
    }
  };

  const handleVenmoSubmitted = (username: string) => {
    setVenmoUsername(username);
    setShowVenmoDialog(false);
    setStep('enter-amount');
  };

  const handleSubmitAmount = async () => {
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }
    if (parsedAmount > 10000) {
      toast.error("Amount cannot exceed $10,000");
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
      toast.error("Please enter an amount with up to 2 decimal places");
      return;
    }

    try {
      setSubmitting(true);

      const split = parsedAmount / members.length;
      setSplitAmount(split);

      const costType = travelMode.includes('Rideshare') ? 'rideshare' : 'gas';

      // Insert payment record
      const { data: paymentData, error: paymentError } = await supabase
        .from('uber_payments')
        .insert({
          ride_id: rideId,
          payer_user_id: currentUserId,
          amount: parsedAmount,
          payer_venmo_username: venmoUsername,
          cost_type: costType,
        })
        .select()
        .single();

      if (paymentError) throw paymentError;

      // Create payment reminders for all other members
      const otherMembers = members.filter(m => m.id !== currentUserId);
      if (otherMembers.length > 0) {
        const { error: remindersError } = await supabase
          .from('payment_reminders')
          .insert(
            otherMembers.map(m => ({
              uber_payment_id: paymentData.id,
              user_id: m.id,
            }))
          );

        if (remindersError) throw remindersError;
      }

      const me = members.find((m) => m.id === currentUserId)?.name ?? "A rider";
      await tellRiders(rideId, currentUserId, {
        type: 'payment_amount_entered',
        title: 'Your share of the ride',
        message: `${me} paid ${money(parsedAmount)} for ${eventName}. Your share is ${money(split)}.`,
      });
      emailRiders(rideId, { type: 'payment_request' });

      setStep('show-split');
      onRecorded?.();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the amount'));
    } finally {
      setSubmitting(false);
    }
  };

  const isRideshare = travelMode.includes('Rideshare');

  return (
    <>
      <Dialog open={open && !showVenmoDialog} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          {step === 'venmo-check' && (
            <DialogHeader>
              <DialogTitle>One moment...</DialogTitle>
              <DialogDescription>Loading your profile</DialogDescription>
            </DialogHeader>
          )}

          {step === 'enter-amount' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <DollarSign className="h-5 w-5 text-primary" />
                  {isRideshare ? "What did the ride cost?" : "What did the gas cost?"}
                </DialogTitle>
                <DialogDescription>
                  Enter what you paid in total. It's split evenly between {members.length} people, you included.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="amount">Total ($)</Label>
                  <Input
                    id="amount"
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    disabled={submitting}
                    autoFocus
                  />
                </div>

                <Button 
                  onClick={handleSubmitAmount} 
                  disabled={submitting || !amount}
                  className="w-full"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Split it'
                  )}
                </Button>
              </div>
            </>
          )}

          {step === 'show-split' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" />
                  Done
                </DialogTitle>
                <DialogDescription>
                  They can see what they owe you under My Rides.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="text-center p-6 bg-primary/5 rounded-lg">
                  <p className="text-sm text-muted-foreground mb-2">Each person owes</p>
                  <p className="text-4xl font-bold text-primary">{money(splitAmount)}</p>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium">Told just now:</p>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {members
                      .filter(m => m.id !== currentUserId)
                      .map((member) => (
                        <div key={member.id} className="flex items-center gap-3 p-2 rounded-lg bg-muted/50">
                          <Avatar className="h-8 w-8">
                            <AvatarImage src={member.photo || undefined} />
                            <AvatarFallback>
                              {initials(member.name)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-sm">{member.name}</span>
                        </div>
                      ))}
                  </div>
                </div>

                <Button onClick={() => onOpenChange(false)} className="w-full">
                  Done
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <VenmoUsernameDialog
        open={showVenmoDialog}
        onOpenChange={(next) => {
          setShowVenmoDialog(next);
          if (!next) onOpenChange(false);
        }}
        onSubmitted={handleVenmoSubmitted}
        currentUserId={currentUserId}
      />
    </>
  );
};