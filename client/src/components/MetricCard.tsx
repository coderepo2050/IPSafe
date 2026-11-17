import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { motion } from "framer-motion";
import { LucideIcon } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";

interface MetricCardProps {
  title: string;
  value: string | number;
  subtext?: string;
  icon: LucideIcon;
  trend?: "up" | "down" | "neutral";
  trendValue?: string;
  color?: string;
  data?: any[];
  dataKey?: string;
  delay?: number;
}

export function MetricCard({
  title,
  value,
  subtext,
  icon: Icon,
  trend,
  trendValue,
  color = "#3b82f6",
  data,
  dataKey = "value",
  delay = 0,
}: MetricCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay }}
    >
      <Card className="overflow-hidden relative border-none shadow-lg bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm hover:shadow-xl transition-all duration-300 group">
        <div 
          className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity transform group-hover:scale-110 duration-500"
          style={{ color }}
        >
          <Icon size={80} />
        </div>
        
        <CardContent className="p-6 relative z-10">
          <div className="flex justify-between items-start mb-4">
            <div className="p-3 rounded-2xl bg-opacity-10 backdrop-blur-md" style={{ backgroundColor: `${color}20` }}>
              <Icon size={24} style={{ color }} />
            </div>
            {trend && trendValue && (
              <div className={`flex items-center text-xs font-medium px-2 py-1 rounded-full ${
                trend === "up" ? "text-green-600 bg-green-100 dark:bg-green-900/30" : 
                trend === "down" ? "text-red-600 bg-red-100 dark:bg-red-900/30" : 
                "text-gray-600 bg-gray-100 dark:bg-gray-800"
              }`}>
                {trend === "up" ? "↑" : trend === "down" ? "↓" : "•"} {trendValue}
              </div>
            )}
          </div>
          
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-muted-foreground tracking-wide uppercase">{title}</h3>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-foreground">{value}</span>
            </div>
            {subtext && (
              <p className="text-xs text-muted-foreground mt-1">{subtext}</p>
            )}
          </div>

          {data && data.length > 0 && (
            <div className="absolute bottom-0 left-0 right-0 h-16 opacity-30 group-hover:opacity-50 transition-opacity">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data}>
                  <defs>
                    <linearGradient id={`gradient-${title}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={color} stopOpacity={0.8}/>
                      <stop offset="95%" stopColor={color} stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <Area 
                    type="monotone" 
                    dataKey={dataKey} 
                    stroke={color} 
                    fill={`url(#gradient-${title})`} 
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
