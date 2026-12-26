<script setup lang="ts">
import { use, init, type EChartsType } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { ref, onMounted, onUnmounted, watch } from 'vue'

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])
const props = defineProps<{ count: number; shift: number }>()
const root = ref<HTMLElement>()
let chart: EChartsType
const resize = new ResizeObserver(() => {
  chart?.resize()
  if (chart) update()
})
function update() {
  const start = (8 + props.shift * 8) % 24
  const hours = Array.from({ length: 9 }, (_, i) => String((start + i) % 24).padStart(2, '0'))
  const values = hours.map((_, i) =>
    props.shift === 0 ? [0, 52, 119, 185, 243, 313, 388, 463, 538][i] : i * 75,
  )
  const index = values.filter((n) => n <= props.count).length - 1
  const size = Math.max(10, Math.round(chart.getWidth() * 0.044))
  chart.setOption({
    grid: { left: size * 2.6, top: size * 0.6, right: size, bottom: size * 1.85 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#122236',
      borderColor: '#31495e',
      textStyle: { color: 'white' },
    },
    xAxis: {
      type: 'category',
      data: hours,
      boundaryGap: false,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#a5bad3', fontSize: size, margin: size * 0.5 },
    },
    yAxis: {
      type: 'value',
      max: 600,
      interval: 200,
      splitLine: { lineStyle: { color: '#26384b', type: 'dashed' } },
      axisLabel: { color: '#a5bad3', fontSize: size, margin: size * 0.5 },
    },
    animation: false,
    series: [
      {
        type: 'line',
        name: '计划',
        symbol: 'none',
        lineStyle: { color: '#71859c', type: 'dashed', width: 1.6 },
        data: hours.map((_, i) => i * 65),
      },
      {
        type: 'line',
        name: '实际',
        smooth: 0.24,
        symbol: 'none',
        lineStyle: { color: '#2fd6f8', width: 2.5 },
        data: [...values.slice(0, index), props.count],
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: '#139ac399' },
              { offset: 1, color: '#139ac300' },
            ],
          },
        },
      },
    ],
  })
}
onMounted(() => {
  chart = init(root.value!)
  resize.observe(root.value!)
  update()
})
watch(() => props.count, update)
onUnmounted(() => {
  resize.disconnect()
  chart.dispose()
})
</script>
<template><div class="trend" ref="root"></div></template>
