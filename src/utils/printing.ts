import { Capacitor } from '@capacitor/core';
import { Printer } from '@capgo/capacitor-printer';

export async function printCurrentView(name: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Printer.printWebView({ name });
      return;
    } catch (error) {
      console.error('Native print dialog could not be opened; trying the WebView print dialog.', error);
    }
  }

  window.print();
}

export async function printFrame(frame: HTMLIFrameElement, name: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Printer.printIframe({ selector: '#print-slip-frame', name });
      return;
    } catch (error) {
      console.error('Native iframe print failed; trying the WebView print dialog.', error);
    }
  }

  frame.contentWindow?.focus();
  frame.contentWindow?.print();
}
