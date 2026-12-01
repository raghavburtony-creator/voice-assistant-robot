import Gio from 'gi://Gio';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

import { DesktopService } from './service.js';
import { BUS_NAME, DBUS_INTERFACE_XML, OBJECT_PATH } from './protocol.js';

export default class OttoDesktopExtension extends Extension {
  enable() {
    this._ownerId = Gio.bus_own_name(
      Gio.BusType.SESSION,
      BUS_NAME,
      Gio.BusNameOwnerFlags.NONE,
      (connection) => {
        this._service = new DesktopService();
        this._exported = Gio.DBusExportedObject.wrapJSObject(
          DBUS_INTERFACE_XML,
          this._service,
        );
        this._service.setExportedObject(this._exported);
        this._exported.export(connection, OBJECT_PATH);
      },
      (_connection, _name) => {
        console.log('[otto-desktop] D-Bus name acquired: ' + BUS_NAME);
      },
      (_connection, _name) => {
        console.error('[otto-desktop] could not own the session D-Bus name: ' + BUS_NAME);
      },
    );
  }

  disable() {
    if (this._service) {
      this._service.destroy();
      this._service = null;
    }

    if (this._exported) {
      this._exported.unexport();
      this._exported = null;
    }

    if (this._ownerId) {
      Gio.bus_unown_name(this._ownerId);
      this._ownerId = 0;
    }
  }
}
