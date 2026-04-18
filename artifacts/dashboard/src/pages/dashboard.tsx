import React, { useState } from "react";
import { 
  useGetDashboardSummary, 
  useGetHealthTrend, 
  useGetAnomalySummary, 
  useGetExceptionQueue, 
  useGetThroughput,
  useRouteAlert
} from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Activity, AlertTriangle, CheckCircle, Clock, ShieldCheck, TrendingUp, AlertOctagon } from "lucide-react";
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  BarChart, Bar, PieChart, Pie, Cell, Legend
} from "recharts";
import { format, parseISO } from "date-fns";

export default function Dashboard() {
  const { data: summary, isLoading: loadingSummary } = useGetDashboardSummary();
  const { data: healthTrend, isLoading: loadingTrend } = useGetHealthTrend();
  const { data: anomalies, isLoading: loadingAnomalies } = useGetAnomalySummary();
  const { data: exceptions, isLoading: loadingExceptions, refetch: refetchExceptions } = useGetExceptionQueue();
  const { data: throughput, isLoading: loadingThroughput } = useGetThroughput();
  const routeAlert = useRouteAlert();

  const handleRouteAlert = (recordId: number, partNumber: string, anomalyType: string, anomalyScore: number, defectCode: string | null) => {
    routeAlert.mutate({
      data: {
        productionRecordId: recordId,
        partNumber,
        anomalyType,
        anomalyScore,
        defectCode
      }
    }, {
      onSuccess: () => {
        refetchExceptions();
      }
    });
  };

  const getScoreColor = (score: number) => {
    if (score >= 85) return "text-green-500";
    if (score >= 65) return "text-yellow-500";
    return "text-red-500";
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity.toUpperCase()) {
      case "CRITICAL": return <Badge variant="destructive" className="bg-red-500 hover:bg-red-600">Critical</Badge>;
      case "HIGH": return <Badge variant="destructive" className="bg-orange-500 hover:bg-orange-600">High</Badge>;
      case "MEDIUM": return <Badge variant="outline" className="text-yellow-600 border-yellow-600">Medium</Badge>;
      default: return <Badge variant="secondary">Low</Badge>;
    }
  };

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

  return (
    <>
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="border-l-4 border-l-primary shadow-sm" data-testid="kpi-health-score">
          <CardContent className="p-6">
            <div className="flex items-center justify-between space-y-0 pb-2">
              <p className="text-sm font-medium text-muted-foreground">Process Health Score</p>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="flex items-baseline space-x-2">
              {loadingSummary ? <Skeleton className="h-10 w-24" /> : (
                <h2 className={`text-4xl font-bold tracking-tight ${getScoreColor(summary?.healthScore || 0)}`}>
                  {summary?.healthScore || 0}
                </h2>
              )}
              <span className="text-sm text-muted-foreground">/ 100</span>
            </div>
            <p className="text-xs text-muted-foreground mt-2">Target &gt; 85</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm" data-testid="kpi-total-records">
          <CardContent className="p-6">
            <div className="flex items-center justify-between space-y-0 pb-2">
              <p className="text-sm font-medium text-muted-foreground">Records Processed</p>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="flex items-baseline space-x-2">
              {loadingSummary ? <Skeleton className="h-10 w-24" /> : (
                <h2 className="text-4xl font-bold tracking-tight text-foreground">
                  {(summary?.totalRecords || 0).toLocaleString()}
                </h2>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-2">Today</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm" data-testid="kpi-anomaly-rate">
          <CardContent className="p-6">
            <div className="flex items-center justify-between space-y-0 pb-2">
              <p className="text-sm font-medium text-muted-foreground">Anomaly Rate</p>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="flex items-baseline space-x-2">
              {loadingSummary ? <Skeleton className="h-10 w-24" /> : (
                <h2 className="text-4xl font-bold tracking-tight text-foreground">
                  {summary?.anomalyRate ? (summary.anomalyRate * 100).toFixed(1) : 0}%
                </h2>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {summary?.flaggedRecords || 0} flagged records
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-sm" data-testid="kpi-compliance-rate">
          <CardContent className="p-6">
            <div className="flex items-center justify-between space-y-0 pb-2">
              <p className="text-sm font-medium text-muted-foreground">Compliance Rate</p>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="flex items-baseline space-x-2">
              {loadingSummary ? <Skeleton className="h-10 w-24" /> : (
                <h2 className="text-4xl font-bold tracking-tight text-foreground">
                  {summary?.complianceRate ? (summary.complianceRate * 100).toFixed(1) : 0}%
                </h2>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-2">Regulatory standards met</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Health Trend Chart */}
        <Card className="shadow-sm" data-testid="chart-health-trend">
          <CardHeader>
            <CardTitle>Health Score Trend (30 Days)</CardTitle>
            <CardDescription>Daily process health vs target</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full">
              {loadingTrend ? <Skeleton className="w-full h-full" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={healthTrend} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis 
                      dataKey="scoreDate" 
                      tickFormatter={(val) => format(parseISO(val), 'MMM d')}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }}
                      dy={10}
                    />
                    <YAxis 
                      domain={[0, 100]} 
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }}
                      dx={-10}
                    />
                    <Tooltip 
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      labelFormatter={(val) => format(parseISO(val as string), 'MMM d, yyyy')}
                    />
                    <Line type="monotone" dataKey="healthScore" stroke="#3b82f6" strokeWidth={3} dot={false} activeDot={{ r: 6 }} name="Health Score" />
                    <Line type="step" dataKey={() => 85} stroke="#10b981" strokeWidth={2} strokeDasharray="5 5" name="Target" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Throughput Bar Chart */}
        <Card className="shadow-sm" data-testid="chart-throughput">
          <CardHeader>
            <CardTitle>Daily Throughput</CardTitle>
            <CardDescription>Total records processed per day</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full">
              {loadingThroughput ? <Skeleton className="w-full h-full" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={throughput} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis 
                      dataKey="batchDate" 
                      tickFormatter={(val) => format(parseISO(val), 'MMM d')}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }}
                      dy={10}
                    />
                    <YAxis 
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }}
                      dx={-10}
                    />
                    <Tooltip 
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      labelFormatter={(val) => format(parseISO(val as string), 'MMM d, yyyy')}
                    />
                    <Bar dataKey="totalRecords" fill="#94a3b8" radius={[4, 4, 0, 0]} name="Total Records" />
                    <Bar dataKey="flaggedRecords" fill="#ef4444" radius={[4, 4, 0, 0]} name="Flagged" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Anomaly Breakdown by Type */}
        <Card className="shadow-sm lg:col-span-1" data-testid="chart-anomaly-type">
          <CardHeader>
            <CardTitle>Anomalies by Type</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[250px] w-full">
              {loadingAnomalies ? <Skeleton className="w-full h-full" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={anomalies?.byType || []}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={2}
                      dataKey="count"
                      nameKey="anomalyType"
                    >
                      {anomalies?.byType.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                    <Legend verticalAlign="bottom" height={36} iconType="circle" />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Alerts by Team */}
        <Card className="shadow-sm lg:col-span-2" data-testid="chart-anomaly-team">
          <CardHeader>
            <CardTitle>Open Alerts by Routing Team</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[250px] w-full">
              {loadingAnomalies ? <Skeleton className="w-full h-full" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={anomalies?.byTeam || []} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                    <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 12 }} />
                    <YAxis type="category" dataKey="team" axisLine={false} tickLine={false} tick={{ fill: '#4b5563', fontSize: 12, fontWeight: 500 }} />
                    <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                    <Bar dataKey="openAlerts" fill="#3b82f6" radius={[0, 4, 4, 0]} name="Open Alerts" barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Anomaly Rate & Compliance Rate Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="shadow-sm" data-testid="chart-anomaly-trend">
          <CardHeader>
            <CardTitle>Anomaly Rate Trend (30 Days)</CardTitle>
            <CardDescription>Daily percentage of flagged records</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[250px] w-full">
              {loadingTrend ? <Skeleton className="w-full h-full" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={healthTrend} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis
                      dataKey="scoreDate"
                      tickFormatter={(val) => format(parseISO(val), 'MMM d')}
                      axisLine={false} tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }} dy={10}
                    />
                    <YAxis
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      axisLine={false} tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }} dx={-10}
                    />
                    <Tooltip
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      labelFormatter={(val) => format(parseISO(val as string), 'MMM d, yyyy')}
                      formatter={(val: number) => [`${(val * 100).toFixed(2)}%`, 'Anomaly Rate']}
                    />
                    <Line type="monotone" dataKey="anomalyRate" stroke="#ef4444" strokeWidth={2} dot={false} activeDot={{ r: 5 }} name="Anomaly Rate" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm" data-testid="chart-compliance-trend">
          <CardHeader>
            <CardTitle>Compliance Rate Trend (30 Days)</CardTitle>
            <CardDescription>Daily percentage of records passing validation</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[250px] w-full">
              {loadingTrend ? <Skeleton className="w-full h-full" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={healthTrend} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis
                      dataKey="scoreDate"
                      tickFormatter={(val) => format(parseISO(val), 'MMM d')}
                      axisLine={false} tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }} dy={10}
                    />
                    <YAxis
                      domain={[0.7, 1]}
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      axisLine={false} tickLine={false}
                      tick={{ fill: '#6b7280', fontSize: 12 }} dx={-10}
                    />
                    <Tooltip
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      labelFormatter={(val) => format(parseISO(val as string), 'MMM d, yyyy')}
                      formatter={(val: number) => [`${(val * 100).toFixed(2)}%`, 'Compliance Rate']}
                    />
                    <Line type="monotone" dataKey="complianceRate" stroke="#10b981" strokeWidth={2} dot={false} activeDot={{ r: 5 }} name="Compliance Rate" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Flagged Record Types */}
      <Card className="shadow-sm" data-testid="top-flagged-types">
        <CardHeader>
          <CardTitle>Top Flagged Record Types (30 Days)</CardTitle>
          <CardDescription>Anomaly type breakdown with count and share of total flags</CardDescription>
        </CardHeader>
        <CardContent>
          {loadingAnomalies ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <div className="rounded-md border">
              <Table data-testid="flagged-types-table">
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead>Anomaly Type</TableHead>
                    <TableHead className="text-right">Count</TableHead>
                    <TableHead className="text-right">% of Total Flagged</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {anomalies && anomalies.byType.length > 0 ? (
                    anomalies.byType.map((row, i) => {
                      const pct = anomalies.totalFlagged > 0
                        ? ((row.count / anomalies.totalFlagged) * 100).toFixed(1)
                        : "0.0";
                      return (
                        <TableRow key={row.anomalyType}>
                          <TableCell className="font-medium">
                            <span className="flex items-center gap-2">
                              <span
                                className="inline-block w-2.5 h-2.5 rounded-full"
                                style={{ background: COLORS[i % COLORS.length] }}
                              />
                              {row.anomalyType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-mono">{row.count.toLocaleString()}</TableCell>
                          <TableCell className="text-right text-muted-foreground">{pct}%</TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={3} className="h-16 text-center text-muted-foreground">
                        No flagged records in the last 30 days.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Exception Queue */}
      <Card className="shadow-sm" data-testid="exception-queue">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Exception Queue</CardTitle>
            <CardDescription>Flagged records requiring engineering review</CardDescription>
          </div>
          <Badge variant="outline" className="px-3 py-1 font-medium">
            <AlertOctagon className="w-4 h-4 mr-2 text-red-500" />
            {exceptions?.length || 0} Pending
          </Badge>
        </CardHeader>
        <CardContent>
          {loadingExceptions ? (
            <div className="space-y-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="w-[100px]">ID</TableHead>
                    <TableHead>Part Number</TableHead>
                    <TableHead>Line</TableHead>
                    <TableHead>Anomaly Type</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Routed Team</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {exceptions && exceptions.length > 0 ? (
                    exceptions.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell className="font-mono text-xs font-medium">{record.id}</TableCell>
                        <TableCell className="font-medium">{record.partNumber}</TableCell>
                        <TableCell>{record.lineId}</TableCell>
                        <TableCell>
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-orange-500"></span>
                            {record.anomalyType}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-sm">{(record.anomalyScore * 100).toFixed(0)}</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium">
                            {record.routedTeam}
                          </Badge>
                        </TableCell>
                        <TableCell>{getSeverityBadge(record.severity)}</TableCell>
                        <TableCell className="text-right">
                          <Button 
                            variant="outline" 
                            size="sm" 
                            data-testid={`button-route-${record.id}`}
                            onClick={() => handleRouteAlert(record.id, record.partNumber, record.anomalyType, record.anomalyScore, record.defectCode)}
                            disabled={routeAlert.isPending}
                          >
                            {routeAlert.isPending ? "Routing..." : "Re-Route"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                        No exceptions in the queue.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}