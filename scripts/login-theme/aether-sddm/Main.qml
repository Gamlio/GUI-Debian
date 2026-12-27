import QtQuick 2.15
import QtQuick.Controls 2.15
import SddmComponents 2.0

Rectangle {
    id: root
    width: 1920
    height: 1080
    color: "#050507"

    property string ownerName: config.displayName || "Chủ nhân"
    property int sessionIndex: {
        for (var i = 0; i < sessionModel.count; i++) {
            var n = (sessionModel.data(sessionModel.index(i, 0), Qt.UserRole + 4) || "").toLowerCase();
            if (n.indexOf("aether") !== -1) return i;
        }
        return sessionModel.lastIndex >= 0 ? sessionModel.lastIndex : 0;
    }
    property string errorText: ""
    property string powerConfirm: ""

    Image {
        anchors.fill: parent
        source: config.background || ""
        fillMode: Image.PreserveAspectCrop
        opacity: 0.45
    }

    Rectangle {
        anchors.fill: parent
        gradient: Gradient {
            GradientStop { position: 0.0; color: "#D9050507" }
            GradientStop { position: 0.55; color: "#C809090E" }
            GradientStop { position: 1.0; color: "#E6050507" }
        }
    }

    Timer {
        id: clockTimer
        interval: 1000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: {
            var d = new Date();
            var days = ["CHỦ NHẬT", "THỨ HAI", "THỨ BA", "THỨ TƯ", "THỨ NĂM", "THỨ SÁU", "THỨ BẢY"];
            function pad(n) { return n < 10 ? "0" + n : "" + n; }
            hourTxt.text = pad(d.getHours());
            minTxt.text = pad(d.getMinutes());
            dateTxt.text = days[d.getDay()] + " · " + pad(d.getDate()) + " · " + pad(d.getMonth() + 1) + " · " + d.getFullYear();
        }
    }

    Connections {
        target: sddm
        function onLoginFailed() {
            passwordInput.text = "";
            errorText = "Mật khẩu Linux không đúng";
            passwordInput.forceActiveFocus();
        }
        function onLoginSucceeded() {
            errorText = "";
        }
    }

    function submitLogin() {
        if (!passwordInput.text || passwordInput.text.length === 0) {
            errorText = "Nhập mật khẩu để mở khóa";
            passwordInput.forceActiveFocus();
            return;
        }
        var targetUser = userModel.lastUser || (userModel.count > 0 ? userModel.data(userModel.index(0, 0), Qt.UserRole + 1) : "");
        sddm.login(targetUser, passwordInput.text, sessionIndex);
    }

    // Center Stage — Login 2 (Typo Minimal)
    Column {
        anchors.centerIn: parent
        anchors.verticalCenterOffset: -24
        spacing: 0

        Text {
            id: dateTxt
            anchors.horizontalCenter: parent.horizontalCenter
            color: "#FB923C"
            font.pixelSize: 13
            font.letterSpacing: 3.0
            font.bold: true
            text: "CHỦ NHẬT · 27 · 12 · 2026"
        }

        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.topMargin: 8
            spacing: 8
            Text {
                id: hourTxt
                color: "#FAFAFA"
                font.pixelSize: 116
                font.weight: Font.ExtraLight
                text: "10"
            }
            Text {
                color: "#FB923C"
                font.pixelSize: 112
                font.weight: Font.ExtraLight
                text: ":"
            }
            Text {
                id: minTxt
                color: "#FAFAFA"
                font.pixelSize: 116
                font.weight: Font.ExtraLight
                text: "08"
            }
        }

        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            width: 48
            height: 2
            radius: 1
            color: "#FB923C"
        }

        Item { width: 1; height: 18 }

        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: 8
            Rectangle {
                width: 7; height: 7; radius: 4
                color: "#FB923C"
                anchors.verticalCenter: parent.verticalCenter
            }
            Text {
                text: root.ownerName
                color: "#E4E4E7"
                font.pixelSize: 15
                font.weight: Font.Medium
            }
        }

        Item { width: 1; height: 34 }

        // Minimal hairline bottom-border password field
        Item {
            anchors.horizontalCenter: parent.horizontalCenter
            width: 360
            height: 46

            TextField {
                id: passwordInput
                anchors.left: parent.left
                anchors.right: submitBtn.left
                anchors.rightMargin: 10
                anchors.verticalCenter: parent.verticalCenter
                echoMode: TextInput.Password
                color: "#FAFAFA"
                placeholderText: "Mật khẩu..."
                placeholderTextColor: "#71717A"
                font.pixelSize: 15
                focus: true
                background: Item {}
                onAccepted: root.submitLogin()
                onTextChanged: root.errorText = ""
            }

            Rectangle {
                id: submitBtn
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                width: 36; height: 36; radius: 18
                color: submitArea.containsMouse ? "#FDBA74" : "#FB923C"
                Text {
                    anchors.centerIn: parent
                    text: "→"
                    color: "#050507"
                    font.pixelSize: 16
                    font.bold: true
                }
                MouseArea {
                    id: submitArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.submitLogin()
                }
            }

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                height: 1.5
                color: root.errorText.length > 0 ? "#F87171" : "#FB923C"
                opacity: 0.7
            }
        }

        Item { width: 1; height: 12 }

        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            height: 20
            text: root.errorText
            color: "#F87171"
            font.pixelSize: 12
        }
    }

    // Bottom-Right Compact Icon Power Bar ONLY (Login 1 style — ZERO redundant session text!)
    Rectangle {
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.rightMargin: 32
        anchors.bottomMargin: 24
        height: 48
        width: powerRow.width + 16
        radius: 24
        color: "#E00A0A0E"
        border.color: "#1CFFFFFF"
        border.width: 1

        Row {
            id: powerRow
            anchors.centerIn: parent
            spacing: 6

            // Sleep
            Rectangle {
                width: 36; height: 36; radius: 18
                color: slArea.containsMouse ? "#1FFFFFFF" : "#0AFFFFFF"
                Text { anchors.centerIn: parent; text: "☾"; color: "#FBBF24"; font.pixelSize: 15 }
                MouseArea {
                    id: slArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                    onClicked: sddm.suspend()
                }
            }

            // Restart (2-step confirm)
            Rectangle {
                width: root.powerConfirm === "restart" ? 86 : 36; height: 36; radius: 18
                color: root.powerConfirm === "restart" ? "#3DFB923C" : (rsArea.containsMouse ? "#1FFFFFFF" : "#0AFFFFFF")
                Text {
                    anchors.centerIn: parent
                    text: root.powerConfirm === "restart" ? "↻ Xác nhận" : "↻"
                    color: root.powerConfirm === "restart" ? "#FDBA74" : "#D4D4D8"
                    font.pixelSize: root.powerConfirm === "restart" ? 11 : 16
                    font.bold: root.powerConfirm === "restart"
                }
                MouseArea {
                    id: rsArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        if (root.powerConfirm === "restart") sddm.reboot();
                        else root.powerConfirm = "restart";
                    }
                }
            }

            // Shutdown (2-step confirm)
            Rectangle {
                width: root.powerConfirm === "shutdown" ? 86 : 36; height: 36; radius: 18
                color: root.powerConfirm === "shutdown" ? "#40F87171" : (sdArea.containsMouse ? "#38F87171" : "#1FF87171")
                Text {
                    anchors.centerIn: parent
                    text: root.powerConfirm === "shutdown" ? "⏻ Xác nhận" : "⏻"
                    color: "#F87171"
                    font.pixelSize: root.powerConfirm === "shutdown" ? 11 : 15
                    font.bold: root.powerConfirm === "shutdown"
                }
                MouseArea {
                    id: sdArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        if (root.powerConfirm === "shutdown") sddm.powerOff();
                        else root.powerConfirm = "shutdown";
                    }
                }
            }
        }
    }

    Component.onCompleted: passwordInput.forceActiveFocus()
}
