/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Layout } from './components/Layout';
import { ClusterProvider, useCluster } from './context/ClusterContext';
import { AiCopilotPage } from './pages/AiCopilotPage';
import { ConfigRegistryPage } from './pages/ConfigRegistryPage';
import { EventTimelinePage } from './pages/EventTimelinePage';
import { FaultLabPage } from './pages/FaultLabPage';
import { OverviewPage } from './pages/OverviewPage';
import { PartitionSimulatorPage } from './pages/PartitionSimulatorPage';
import { ReplicationMonitorPage } from './pages/ReplicationMonitorPage';
import { SettingsPage } from './pages/SettingsPage';
import { TopologyPage } from './pages/TopologyPage';

function ActivePageRenderer() {
  const { activePage } = useCluster();

  switch (activePage) {
    case 'overview':
      return <OverviewPage />;
    case 'topology':
      return <TopologyPage />;
    case 'registry':
      return <ConfigRegistryPage />;
    case 'replication':
      return <ReplicationMonitorPage />;
    case 'fault-lab':
      return <FaultLabPage />;
    case 'partitions':
      return <PartitionSimulatorPage />;
    case 'timeline':
      return <EventTimelinePage />;
    case 'copilot':
      return <AiCopilotPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <OverviewPage />;
  }
}

export default function App() {
  return (
    <ClusterProvider>
      <Layout>
        <ActivePageRenderer />
      </Layout>
    </ClusterProvider>
  );
}
