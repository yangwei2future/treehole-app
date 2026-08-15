import React from 'react';
import { AppHeader, AppText, Card, Row, Screen, Section } from '../components';

export default function AccountSecurityScreen({ navigation }) {
  return <Screen scroll>
    <AppHeader title="账号与安全" subtitle="涉及身份和账号状态的设置" onBack={navigation.goBack} />
    <Section title="手机号">
      <Card>
        <Row title="更换手机号" subtitle="更换后需要重新登录" detail="›" onPress={() => navigation.navigate('PhoneChange')} />
      </Card>
    </Section>
    <Section title="账号管理">
      <Card>
        <Row title="注销账号" subtitle="申请后进入 7 天冷静期" detail="›" onPress={() => navigation.navigate('AccountDeletion')} />
      </Card>
      <AppText variant="meta">注销是永久性操作，请确认不再使用后再申请。</AppText>
    </Section>
  </Screen>;
}
