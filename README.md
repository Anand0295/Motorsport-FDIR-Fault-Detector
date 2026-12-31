# Motorsport Actuator & Sensor FDIR Fault Detector

## About Dataset

Uses real 2025 Formula 1 timing telemetry (`data/f1_laps_raw.csv`, 13,491 laps from `TracingInsights-Archive/2025`) to demonstrate residual-based Fault Detection, Isolation, and Recovery (FDIR) between total lap time and summed sector sensors (`s1 + s2 + s3`).

## Dataset Features

- **lap_time, s1, s2, s3:** Real timing channels used to compute physical consistency residuals.

## Potential Applications

- Detecting sensor drift and actuator faults in motorsport and aerospace telemetry pipelines.

## Learning Objectives

- Implement residual-based FDIR thresholds and fault isolation in Python.

## Dataset Characteristics

- **Rows:** 13,491 real 2025 F1 laps
- **Domain:** Motorsport & Aerospace FDIR
