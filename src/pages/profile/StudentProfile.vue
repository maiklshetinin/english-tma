<script setup>
import { student } from '../../store/app'
import Avatar from '../../components/Avatar.vue'
import StatsGrid from '../../components/StatsGrid.vue'
import PaymentCard from '../../components/PaymentCard.vue'
import DemoSwitch from './components/DemoSwitch.vue'
import HapticSwitch from './components/HapticSwitch.vue'
import SoundSwitch from './components/SoundSwitch.vue'
import SwipeSwitch from './components/SwipeSwitch.vue'
import WakeSwitch from './components/WakeSwitch.vue'
import AppVersion from './components/AppVersion.vue'
import LogoutButton from './components/LogoutButton.vue'
import { useAuthStore } from '../../stores/auth'
const auth = useAuthStore()
</script>
<template>
  <div class="page">
    <div class="card row" style="justify-content:flex-start;gap:16px">
      <Avatar :s="student" :size="64" />
      <div><h3 style="margin:0">{{ auth.user?.first_name || student.name }}</h3>
        <div class="hint">{{ auth.user?.username ? '@' + auth.user.username : 'Ученик' }} · {{ student.level }}</div></div>
    </div>
    <StatsGrid /><PaymentCard /><SoundSwitch /><HapticSwitch /><SwipeSwitch /><WakeSwitch /><DemoSwitch />
    <LogoutButton />
    <AppVersion />
  </div>
</template>
