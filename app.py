import numpy as np
import pandas as pd
import streamlit as st

st.set_page_config(page_title="Motorsport Actuator & Sensor FDIR Fault Detector", layout="wide")


@st.cache_data
def load_telemetry():
    df = pd.read_csv("data/f1_laps_raw.csv")
    for c in ["lap", "lap_time", "s1", "s2", "s3", "life"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    return df.dropna(subset=["lap_time", "s1", "s2", "s3"]).copy()


df = load_telemetry()
st.title("Motorsport Actuator & Sensor FDIR Fault Detector")

with st.sidebar:
    st.header("FDIR Configuration")
    drivers = sorted(df["driver"].unique().tolist())
    driver = st.selectbox("Driver Telemetry", drivers, index=0)
    drift_pct = st.slider("Injected Sensor Drift (%)", 0.0, 15.0, 3.0, 0.5)
    threshold_s = st.slider("Residual Fault Threshold (s)", 0.2, 5.0, 1.0, 0.2)

sub = df[df["driver"] == driver].head(50).copy().reset_index(drop=True)
expected = sub["s1"] + sub["s2"] + sub["s3"]
measured = sub["lap_time"] * (1.0 + drift_pct / 100.0)
residual = np.abs(measured - expected)
fault_flag = residual > threshold_s

with st.container(border=True):
    m1, m2, m3 = st.columns(3)
    m1.metric("Samples Monitored", len(sub))
    m2.metric("Detected Faults", int(fault_flag.sum()))
    m3.metric("Max Residual", f"{residual.max():.2f} s")

with st.container(border=True):
    st.subheader("Residual Signal (|Measured Lap - Sum of Sectors|)")
    chart_df = pd.DataFrame({"Sample": np.arange(len(sub)), "Residual (s)": residual, "Threshold (s)": threshold_s})
    st.line_chart(chart_df.set_index("Sample"))
