import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, AppText, Button, Card, Row, Screen, Section } from '../components';
import { useSession } from '../session/SessionContext';
import { colors, radii, shadows, spacing } from '../theme';

export default function SettingsScreen({ navigation }) {
  const { logout } = useSession();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const closeLogout = () => { if (!logoutPending) setLogoutOpen(false); };
  const confirmLogout = async () => {
    if (logoutPending) return;
    setLogoutPending(true);
    try {
      await logout();
    } finally {
      setLogoutPending(false);
    }
  };

  return <Screen scroll>
    <Modal transparent visible={logoutOpen} animationType="fade" statusBarTranslucent onRequestClose={closeLogout}>
      <View style={styles.modalRoot} accessibilityViewIsModal>
        <Pressable accessibilityLabel="取消退出登录" style={styles.modalBackdrop} onPress={closeLogout} disabled={logoutPending} />
        <View style={styles.logoutSheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.logoutIcon}>
            <Ionicons name="log-out-outline" size={25} color={colors.danger} />
          </View>
          <AppText variant="heading" style={styles.logoutTitle}>要退出当前账号吗？</AppText>
          <AppText color="inkMuted" style={styles.logoutDescription}>
            聊天记录和匿名资料会继续保留，下次使用当前手机号登录即可回来。
          </AppText>
          <Button title="暂不退出" onPress={closeLogout} disabled={logoutPending} style={styles.keepButton} />
          <Button title="退出登录" variant="ghost" onPress={confirmLogout} pending={logoutPending} disabled={logoutPending} textStyle={styles.logoutButtonText} style={styles.logoutButton} />
        </View>
      </View>
    </Modal>
    <AppHeader title="设置" subtitle="管理账号与使用边界" onBack={navigation.goBack} />
    <Section>
      <Card>
        <Row title="账号与安全" subtitle="手机号、账号注销" detail="›" onPress={() => navigation.navigate('AccountSecurity')} />
        <Row title="帮助与安全" subtitle="社区约定、屏蔽名单" detail="›" onPress={() => navigation.navigate('SafetyCenter')} />
      </Card>
    </Section>
    <Button title="退出登录" variant="secondary" onPress={() => setLogoutOpen(true)} />
  </Screen>;
}

const styles = StyleSheet.create({
  modalRoot: { flex:1, justifyContent:'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor:'rgba(37, 34, 43, 0.28)' },
  logoutSheet: {
    backgroundColor:colors.surface,
    borderTopLeftRadius:28,
    borderTopRightRadius:28,
    paddingBottom:spacing.xxxl,
    paddingHorizontal:spacing.xxl,
    paddingTop:spacing.sm,
    ...shadows.floating,
  },
  sheetHandle: { alignSelf:'center', backgroundColor:colors.border, borderRadius:radii.full, height:4, marginBottom:spacing.xl, width:40 },
  logoutIcon: { alignItems:'center', alignSelf:'center', backgroundColor:colors.dangerSoft, borderRadius:radii.full, height:52, justifyContent:'center', width:52 },
  logoutTitle: { marginTop:spacing.lg, textAlign:'center' },
  logoutDescription: { marginTop:spacing.sm, paddingHorizontal:spacing.sm, textAlign:'center' },
  keepButton: { marginTop:spacing.xxl },
  logoutButton: { marginTop:spacing.sm },
  logoutButtonText: { color:colors.danger },
});
