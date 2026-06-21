import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Sparkles,
  Loader2,
  TrendingDown,
  FlaskConical,
  Target,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

interface Experiment {
  name: string;
  description: string;
  success_metric: string;
  effort: "low" | "medium" | "high";
}

interface Insight {
  title: string;
  category: "activation" | "engagement" | "retention" | "monetization" | "virality";
  severity: "high" | "medium" | "low";
  finding: string;
  experiment: Experiment;
  expected_impact: string;
}

interface InsightsPayload {
  summary: string;
  funnel_health: "strong" | "moderate" | "at_risk";
  insights: Insight[];
}

interface GrowthData {
  metrics: {
    funnel: Record<string, number>;
    [key: string]: Record<string, number> | string;
  };
  insights: InsightsPayload;
}

const FUNNEL_LABELS: Record<string, string> = {
  signed_up: "Signed Up",
  expressed_event_interest: "Expressed Event Interest",
  joined_a_ride: "Joined a Ride",
  completed_a_ride: "Completed a Ride",
  participated_in_payment: "Participated in Payment",
};

const SEVERITY_STYLES: Record<Insight["severity"], string> = {
  high: "bg-red-100 text-red-800 hover:bg-red-100",
  medium: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  low: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100",
};

const HEALTH_STYLES: Record<InsightsPayload["funnel_health"], string> = {
  strong: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100",
  moderate: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  at_risk: "bg-red-100 text-red-800 hover:bg-red-100",
};

const CATEGORY_STYLES: Record<Insight["category"], string> = {
  activation: "bg-blue-100 text-blue-800 hover:bg-blue-100",
  engagement: "bg-purple-100 text-purple-800 hover:bg-purple-100",
  retention: "bg-teal-100 text-teal-800 hover:bg-teal-100",
  monetization: "bg-orange-100 text-orange-800 hover:bg-orange-100",
  virality: "bg-pink-100 text-pink-800 hover:bg-pink-100",
};

export const GrowthInsightsTab = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<GrowthData | null>(null);

  const generateInsights = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: result, error: fnError } = await supabase.functions.invoke("growth-insights");
      if (fnError) throw fnError;
      if (result?.error) throw new Error(result.error);
      setData(result as GrowthData);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate insights");
    } finally {
      setLoading(false);
    }
  };

  const funnel = data?.metrics.funnel as Record<string, number> | undefined;
  const funnelEntries = funnel ? Object.entries(funnel) : [];
  const funnelMax = funnelEntries.length ? Math.max(...funnelEntries.map(([, v]) => v), 1) : 1;

  return (
    <div className="space-y-6">
      <Card className="bg-gradient-to-br from-primary/10 to-accent/10">
        <CardHeader>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5" />
                AI Growth Insights
              </CardTitle>
              <CardDescription className="mt-1">
                Claude analyzes the live growth funnel, finds drop-off points, and proposes
                shippable experiments
              </CardDescription>
            </div>
            <Button onClick={generateInsights} disabled={loading} aria-label="Generate AI growth insights">
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Analyzing funnel...
                </>
              ) : data ? (
                <>
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Re-run Analysis
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 mr-2" />
                  Generate Insights
                </>
              )}
            </Button>
          </div>
        </CardHeader>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Analysis failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!data && !loading && !error && (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Sparkles className="w-8 h-8 mx-auto mb-3 opacity-50" />
            <p>Run an analysis to see funnel drop-offs and AI-suggested growth experiments.</p>
          </CardContent>
        </Card>
      )}

      {data && (
        <>
          <Card>
            <CardHeader className="flex flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle className="text-lg">Executive Summary</CardTitle>
              </div>
              <Badge className={HEALTH_STYLES[data.insights.funnel_health]}>
                {data.insights.funnel_health.replace("_", " ")}
              </Badge>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed">{data.insights.summary}</p>
            </CardContent>
          </Card>

          {funnelEntries.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <TrendingDown className="w-5 h-5" />
                  User Funnel
                </CardTitle>
                <CardDescription>Distinct users at each stage</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {funnelEntries.map(([key, value], i) => {
                  const prev = i > 0 ? funnelEntries[i - 1][1] : null;
                  const conversion = prev && prev > 0 ? Math.round((value / prev) * 100) : null;
                  return (
                    <div key={key}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span>{FUNNEL_LABELS[key] ?? key}</span>
                        <span className="text-muted-foreground">
                          {value}
                          {conversion !== null && (
                            <span className="ml-2 text-xs">({conversion}% of prev)</span>
                          )}
                        </span>
                      </div>
                      <div className="h-3 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.max((value / funnelMax) * 100, 2)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <div className="space-y-4">
            {data.insights.insights.map((insight, i) => (
              <Card key={i}>
                <CardHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={SEVERITY_STYLES[insight.severity]}>
                      {insight.severity} severity
                    </Badge>
                    <Badge className={CATEGORY_STYLES[insight.category]}>{insight.category}</Badge>
                  </div>
                  <CardTitle className="text-lg mt-2">{insight.title}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm leading-relaxed">{insight.finding}</p>

                  <div className="rounded-lg border bg-muted/40 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-medium text-sm">
                        <FlaskConical className="w-4 h-4" />
                        Experiment: {insight.experiment.name}
                      </div>
                      <Badge variant="outline">{insight.experiment.effort} effort</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{insight.experiment.description}</p>
                    <div className="flex items-start gap-2 text-sm">
                      <Target className="w-4 h-4 mt-0.5 shrink-0" />
                      <span>
                        <span className="font-medium">Success metric:</span>{" "}
                        {insight.experiment.success_metric}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm">
                    <span className="font-medium">Expected impact:</span> {insight.expected_impact}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
